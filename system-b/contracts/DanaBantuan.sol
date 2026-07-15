// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/**
 * @title DanaBantuan (Aid Fund) — System B, the blockchain-based transparency system.
 * @author Kelompok 14 — Enhancing E-Government Transparency Using Blockchain
 *
 * @notice A realistic, on-chain government aid-fund management system, and the decentralized
 *         counterpart to System A (the centralized Flask API). It models the full aid
 *         lifecycle used by a real disbursement program:
 *
 *             register  ->  verify  ->  disburse  ->  audit
 *
 *         and issues a real ERC-20 token — the "Dana Bantuan Token" (DBT) — which is minted
 *         to a beneficiary only when their aid is disbursed, so the aid is a tangible,
 *         publicly verifiable on-chain balance.
 *
 *         Integrity properties (demonstrable live and covered by the test suite):
 *           1. ACCESS CONTROL — writes are role-gated: the admin registers/disburses and
 *              manages roles; a separate verifier approves eligibility. Any other caller
 *              reverts.
 *           2. IMMUTABILITY   — there is no function to edit or delete a record, a
 *              beneficiary can be registered only once (re-registration reverts), and the
 *              status can only move forward through the lifecycle. There is therefore no
 *              on-chain equivalent to System A's silent edit/delete of a record.
 *           3. AUDITABILITY   — every state change emits an event (the permanent audit trail)
 *              and every disbursement emits the ERC-20 Transfer. The only way to write is
 *              through functions that log, so nothing changes without a trace. Even a blocked
 *              tamper, once broadcast, is permanently recorded as a failed transaction.
 *           4. BUDGET CONTROL — an on-chain program budget is enforced: allocations cannot
 *              exceed the funded budget, giving verifiable fiscal accountability.
 *
 *         Indonesian identifiers (dana = fund, penerima = recipient) match the thesis paper.
 */
contract DanaBantuan is ERC20 {
    // ===================================================================
    // 1. TYPES & STATE
    // ===================================================================

    /// @dev Lifecycle stages. Status can only move forward, never backward or sideways.
    enum Status {
        None, // 0 — no record
        Registered, // 1 — created, awaiting eligibility verification
        Verified, // 2 — eligibility approved, awaiting disbursement
        Disbursed // 3 — aid paid out (DBT minted)
    }

    /// @dev A single aid-fund recipient record. Once written its identity fields never change.
    struct Recipient {
        string nik; // national ID number (identity)
        string name; // human-readable name
        address wallet; // recipient's wallet address (the record key)
        uint256 amount; // aid amount in whole units (minted 1:1 as DBT at disbursement)
        Status status; // current lifecycle stage
        uint256 registeredAt;
        uint256 verifiedAt;
        uint256 disbursedAt;
        bool exists;
    }

    /// @notice The wallet that deployed the contract. Full administrative authority.
    address public admin;

    /// @notice A separate role that approves eligibility (separation of duties). Defaults to
    ///         the admin until explicitly set.
    address public verifier;

    /// @notice On-chain program budget accounting (fiscal accountability).
    uint256 public totalBudget;
    uint256 public totalAllocated; // sum of registered amounts
    uint256 public totalDisbursed; // sum of disbursed amounts

    mapping(address => Recipient) private recipients;
    address[] private recipientAddresses;

    // ===================================================================
    // 2. EVENTS  (the permanent on-chain audit trail)
    // ===================================================================

    event RecipientRegistered(address indexed wallet, string nik, string name, uint256 amount, address indexed by, uint256 timestamp);
    event RecipientVerified(address indexed wallet, address indexed by, uint256 timestamp);
    event FundDisbursed(address indexed wallet, uint256 amount, address indexed by, uint256 timestamp);
    event VerifierChanged(address indexed previous, address indexed current, address indexed by);
    event BudgetAdded(uint256 amount, uint256 newTotal, address indexed by);

    // ===================================================================
    // 3. CONSTRUCTOR & ACCESS CONTROL
    // ===================================================================

    constructor(uint256 _initialBudget) ERC20("Dana Bantuan Token", "DBT") {
        admin = msg.sender;
        verifier = msg.sender; // admin acts as verifier until a separate one is set
        totalBudget = _initialBudget;
    }

    modifier onlyAdmin() {
        require(msg.sender == admin, "Error: Hanya admin yang bisa menjalankan fungsi ini."); // only the admin
        _;
    }

    modifier onlyVerifier() {
        require(msg.sender == verifier, "Error: Hanya verifier yang bisa memverifikasi."); // only the verifier
        _;
    }

    /// @notice Assign the eligibility-verifier role (separation of duties). Admin only.
    function setVerifier(address _verifier) external onlyAdmin {
        require(_verifier != address(0), "Error: Verifier tidak boleh kosong.");
        emit VerifierChanged(verifier, _verifier, msg.sender);
        verifier = _verifier;
    }

    /// @notice Top up the program budget. Admin only, logged.
    function addBudget(uint256 _amount) external onlyAdmin {
        require(_amount > 0, "Error: Jumlah harus lebih dari 0.");
        totalBudget += _amount;
        emit BudgetAdded(_amount, totalBudget, msg.sender);
    }

    // ===================================================================
    // 4. LIFECYCLE WRITE FUNCTIONS  (role-gated, append-only, fully logged)
    // ===================================================================

    /**
     * @notice Register a new aid recipient (lifecycle step 1). Admin only.
     * @dev The only way to create a record. Reverts for non-admins, empty identity/wallet,
     *      zero amount, duplicates (immutability), or an allocation exceeding the budget.
     */
    function registerRecipient(
        string calldata _nik,
        string calldata _name,
        address _wallet,
        uint256 _amount
    ) external onlyAdmin {
        require(_wallet != address(0), "Error: Alamat wallet tidak boleh kosong.");
        require(bytes(_nik).length > 0, "Error: NIK tidak boleh kosong.");
        require(_amount > 0, "Error: Jumlah dana harus lebih dari 0.");
        require(!recipients[_wallet].exists, "Error: Penerima sudah terdaftar (data bersifat immutable).");
        require(totalAllocated + _amount <= totalBudget, "Error: Melebihi anggaran (budget) yang tersedia.");

        recipients[_wallet] = Recipient({
            nik: _nik,
            name: _name,
            wallet: _wallet,
            amount: _amount,
            status: Status.Registered,
            registeredAt: block.timestamp,
            verifiedAt: 0,
            disbursedAt: 0,
            exists: true
        });
        recipientAddresses.push(_wallet);
        totalAllocated += _amount;

        emit RecipientRegistered(_wallet, _nik, _name, _amount, msg.sender, block.timestamp);
    }

    /**
     * @notice Verify a recipient's eligibility (lifecycle step 2). Verifier only.
     * @dev Can only advance a Registered record to Verified — never skip or reverse.
     */
    function verifyRecipient(address _wallet) external onlyVerifier {
        require(recipients[_wallet].exists, "Error: Penerima tidak ditemukan.");
        require(recipients[_wallet].status == Status.Registered, "Error: Status tidak valid untuk verifikasi.");

        recipients[_wallet].status = Status.Verified;
        recipients[_wallet].verifiedAt = block.timestamp;
        emit RecipientVerified(_wallet, msg.sender, block.timestamp);
    }

    /**
     * @notice Disburse aid (lifecycle step 3): mints DBT to the recipient. Admin only.
     * @dev Requires the recipient to be Verified first. One-time; advances to Disbursed.
     */
    function disburseFunds(address _wallet) external onlyAdmin {
        require(recipients[_wallet].exists, "Error: Penerima tidak ditemukan.");
        require(recipients[_wallet].status == Status.Verified, "Error: Penerima harus diverifikasi terlebih dahulu.");

        recipients[_wallet].status = Status.Disbursed;
        recipients[_wallet].disbursedAt = block.timestamp;
        totalDisbursed += recipients[_wallet].amount;

        _mint(_wallet, recipients[_wallet].amount * (10 ** decimals()));
        emit FundDisbursed(_wallet, recipients[_wallet].amount, msg.sender, block.timestamp);
    }

    // ===================================================================
    // 5. READ FUNCTIONS  (free, public — full transparency)
    // ===================================================================

    function getRecipient(address _wallet)
        external
        view
        returns (
            string memory nik,
            string memory name,
            address wallet,
            uint256 amount,
            Status status,
            uint256 registeredAt,
            uint256 verifiedAt,
            uint256 disbursedAt
        )
    {
        require(recipients[_wallet].exists, "Error: Penerima tidak ditemukan.");
        Recipient storage r = recipients[_wallet];
        return (r.nik, r.name, r.wallet, r.amount, r.status, r.registeredAt, r.verifiedAt, r.disbursedAt);
    }

    /// @notice Backwards-compatible getter (returns the stored aid amount).
    function getRecipientInfo(address _wallet) external view returns (uint256) {
        return recipients[_wallet].amount;
    }

    function getRecipientCount() external view returns (uint256) {
        return recipientAddresses.length;
    }

    function getAllRecipients() external view returns (Recipient[] memory) {
        Recipient[] memory list = new Recipient[](recipientAddresses.length);
        for (uint256 i = 0; i < recipientAddresses.length; i++) {
            list[i] = recipients[recipientAddresses[i]];
        }
        return list;
    }

    function isRegistered(address _wallet) external view returns (bool) {
        return recipients[_wallet].exists;
    }

    /// @notice Remaining program budget available for new allocations.
    function remainingBudget() external view returns (uint256) {
        return totalBudget - totalAllocated;
    }
}
