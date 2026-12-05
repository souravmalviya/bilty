// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";

/// @notice HIP-719 token facade on Hedera: lets an account or a contract associate itself with an HTS token.
interface IHRC719 {
    function associate() external returns (uint256 responseCode);
}

/// @title BiltyEscrow
/// @notice Holds a shipper's USDC for one freight job and pays it out in stages:
/// 30% of the carrier price at pickup, then the rest of the price plus the broker fee when the
/// receiver signs proof of delivery. Payees are fixed when the job is created, so the broker can
/// start a job and confirm pickup but can never send funds anywhere else.
contract BiltyEscrow is EIP712 {
    using SafeERC20 for IERC20;

    enum Status {
        None,
        Created,
        Funded,
        PickedUp,
        Completed,
        Refunded,
        Disputed,
        Resolved
    }

    struct Job {
        address shipper;
        address carrier;
        address receiver;
        uint64 pickupDeadline;
        uint128 amount;
        uint128 brokerFee;
        Status status;
        bool pickupPaid;
    }

    /// @notice Hedera response codes returned by the HIP-719 facade.
    uint256 private constant HTS_SUCCESS = 22;
    uint256 private constant HTS_TOKEN_ALREADY_ASSOCIATED = 194;

    /// @notice Share of the carrier price paid at pickup, in basis points (30%).
    uint256 public constant PICKUP_BPS = 3_000;

    bytes32 public constant POD_TYPEHASH =
        keccak256("ProofOfDelivery(bytes32 jobId,string containerNo,uint64 deliveredAt)");

    IERC20 public immutable usdc;
    address public immutable broker;

    mapping(bytes32 jobId => Job) private _jobs;

    event UsdcAssociated(uint256 responseCode);
    event JobCreated(
        bytes32 indexed jobId,
        address indexed shipper,
        address indexed carrier,
        address receiver,
        uint128 amount,
        uint128 brokerFee,
        uint64 pickupDeadline
    );
    event JobFunded(bytes32 indexed jobId, uint256 total);
    event PickupConfirmed(bytes32 indexed jobId, uint256 paidToCarrier);
    event DeliveryConfirmed(
        bytes32 indexed jobId,
        string containerNo,
        uint64 deliveredAt,
        uint256 paidToCarrier,
        uint256 paidToBroker
    );
    event Refunded(bytes32 indexed jobId, uint256 amount);
    event DisputeFlagged(bytes32 indexed jobId, address indexed by);
    event DisputeResolved(bytes32 indexed jobId, uint256 toCarrier, uint256 toShipper);

    error NotBroker();
    error NotShipper();
    error NotParty();
    error JobExists();
    error InvalidJob();
    error WrongStatus(Status current);
    error DeadlinePassed();
    error DeadlineNotPassed();
    error BadSignature();
    error InvalidSplit();
    error AssociationFailed(uint256 responseCode);

    modifier onlyBroker() {
        if (msg.sender != broker) revert NotBroker();
        _;
    }

    constructor(IERC20 usdc_, address broker_) EIP712("BiltyEscrow", "1") {
        if (address(usdc_) == address(0) || broker_ == address(0)) revert InvalidJob();
        usdc = usdc_;
        broker = broker_;
    }

    /// @notice Associates this contract with USDC so it can hold it. Safe to call more than once.
    function associateUsdc() external {
        uint256 code = IHRC719(address(usdc)).associate();
        if (code != HTS_SUCCESS && code != HTS_TOKEN_ALREADY_ASSOCIATED) {
            revert AssociationFailed(code);
        }
        emit UsdcAssociated(code);
    }

    /// @notice Records an awarded job. Only the broker can create jobs, and each id is used once.
    function createJob(
        bytes32 jobId,
        address shipper,
        address carrier,
        address receiver,
        uint128 amount,
        uint128 brokerFee,
        uint64 pickupDeadline
    ) external onlyBroker {
        if (_jobs[jobId].status != Status.None) revert JobExists();
        if (
            shipper == address(0) ||
            carrier == address(0) ||
            receiver == address(0) ||
            amount == 0 ||
            pickupDeadline <= block.timestamp
        ) revert InvalidJob();

        _jobs[jobId] = Job({
            shipper: shipper,
            carrier: carrier,
            receiver: receiver,
            pickupDeadline: pickupDeadline,
            amount: amount,
            brokerFee: brokerFee,
            status: Status.Created,
            pickupPaid: false
        });
        emit JobCreated(jobId, shipper, carrier, receiver, amount, brokerFee, pickupDeadline);
    }

    /// @notice The shipper locks the carrier price plus the broker fee. Needs a prior USDC approval.
    function fund(bytes32 jobId) external {
        Job storage job = _jobs[jobId];
        if (job.status != Status.Created) revert WrongStatus(job.status);
        if (msg.sender != job.shipper) revert NotShipper();
        if (block.timestamp > job.pickupDeadline) revert DeadlinePassed();

        uint256 total = uint256(job.amount) + job.brokerFee;
        job.status = Status.Funded;
        usdc.safeTransferFrom(job.shipper, address(this), total);
        emit JobFunded(jobId, total);
    }

    /// @notice Pays the carrier 30% of its price once the container is picked up.
    function confirmPickup(bytes32 jobId) external onlyBroker {
        Job storage job = _jobs[jobId];
        if (job.status != Status.Funded) revert WrongStatus(job.status);
        if (block.timestamp > job.pickupDeadline) revert DeadlinePassed();

        uint256 pickupPay = pickupShare(job.amount);
        job.status = Status.PickedUp;
        job.pickupPaid = true;
        usdc.safeTransfer(job.carrier, pickupPay);
        emit PickupConfirmed(jobId, pickupPay);
    }

    /// @notice Anyone can submit the receiver's signed proof of delivery. The signature is the authority:
    /// it must come from the receiver fixed at job creation. Pays the carrier the rest and the broker its fee.
    function confirmDelivery(
        bytes32 jobId,
        string calldata containerNo,
        uint64 deliveredAt,
        bytes calldata signature
    ) external {
        Job storage job = _jobs[jobId];
        if (job.status != Status.PickedUp) revert WrongStatus(job.status);

        bytes32 digest = _hashTypedDataV4(
            keccak256(abi.encode(POD_TYPEHASH, jobId, keccak256(bytes(containerNo)), deliveredAt))
        );
        (address signer, ECDSA.RecoverError recoverError, ) = ECDSA.tryRecover(digest, signature);
        if (recoverError != ECDSA.RecoverError.NoError || signer != job.receiver) revert BadSignature();

        uint256 deliveryPay = uint256(job.amount) - pickupShare(job.amount);
        uint256 fee = job.brokerFee;
        job.status = Status.Completed;
        usdc.safeTransfer(job.carrier, deliveryPay);
        if (fee > 0) usdc.safeTransfer(broker, fee);
        emit DeliveryConfirmed(jobId, containerNo, deliveredAt, deliveryPay, fee);
    }

    /// @notice Returns everything to the shipper if no pickup happened before the deadline. Anyone can call it.
    function refund(bytes32 jobId) external {
        Job storage job = _jobs[jobId];
        if (job.status != Status.Funded) revert WrongStatus(job.status);
        if (block.timestamp <= job.pickupDeadline) revert DeadlineNotPassed();

        uint256 total = uint256(job.amount) + job.brokerFee;
        job.status = Status.Refunded;
        usdc.safeTransfer(job.shipper, total);
        emit Refunded(jobId, total);
    }

    /// @notice Freezes payouts. The shipper, the carrier or the broker can flag a dispute.
    function flagDispute(bytes32 jobId) external {
        Job storage job = _jobs[jobId];
        if (msg.sender != job.shipper && msg.sender != job.carrier && msg.sender != broker) {
            revert NotParty();
        }
        if (job.status != Status.Funded && job.status != Status.PickedUp) revert WrongStatus(job.status);
        job.status = Status.Disputed;
        emit DisputeFlagged(jobId, msg.sender);
    }

    /// @notice Settles a dispute: the carrier gets at most the unpaid part of its price, the shipper
    /// gets everything else, including the broker fee. The broker never receives disputed funds.
    function resolveDispute(bytes32 jobId, uint256 toCarrier) external onlyBroker {
        Job storage job = _jobs[jobId];
        if (job.status != Status.Disputed) revert WrongStatus(job.status);

        uint256 alreadyPaid = job.pickupPaid ? pickupShare(job.amount) : 0;
        uint256 carrierUnpaid = uint256(job.amount) - alreadyPaid;
        if (toCarrier > carrierUnpaid) revert InvalidSplit();
        uint256 toShipper = uint256(job.amount) + job.brokerFee - alreadyPaid - toCarrier;

        job.status = Status.Resolved;
        if (toCarrier > 0) usdc.safeTransfer(job.carrier, toCarrier);
        if (toShipper > 0) usdc.safeTransfer(job.shipper, toShipper);
        emit DisputeResolved(jobId, toCarrier, toShipper);
    }

    function getJob(bytes32 jobId) external view returns (Job memory) {
        return _jobs[jobId];
    }

    /// @notice 30% of the carrier price, rounded down. The delivery tranche gets the remainder.
    function pickupShare(uint256 amount) public pure returns (uint256) {
        return (amount * PICKUP_BPS) / 10_000;
    }

    function domainSeparator() external view returns (bytes32) {
        return _domainSeparatorV4();
    }
}
