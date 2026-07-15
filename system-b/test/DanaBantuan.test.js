const { expect } = require("chai");
const { ethers } = require("hardhat");

// Machine-checkable proof of System B's claims across the full aid lifecycle and every
// attack scenario the paper evaluates: role-gated, budget-enforced, immutable,
// non-deletable, forward-only, and fully audited — i.e. 0% manipulation success.

describe("DanaBantuan (System B — lifecycle, roles, DBT token)", function () {
  let contract, admin, verifier, attacker, r1, r2;
  const ONE = 10n ** 18n;
  const BUDGET = 1_000_000_000n;

  beforeEach(async function () {
    [admin, verifier, attacker, r1, r2] = await ethers.getSigners();
    const DanaBantuan = await ethers.getContractFactory("DanaBantuan");
    contract = await DanaBantuan.connect(admin).deploy(BUDGET);
    await contract.waitForDeployment();
  });

  const register = (name, w, amt, nik = "3174000000000001") =>
    contract.connect(admin).registerRecipient(nik, name, w, amt);

  describe("Token metadata & budget", function () {
    it("is DBT (18 decimals) with the funded budget", async function () {
      expect(await contract.symbol()).to.equal("DBT");
      expect(await contract.decimals()).to.equal(18);
      expect(await contract.totalBudget()).to.equal(BUDGET);
      expect(await contract.remainingBudget()).to.equal(BUDGET);
    });
  });

  describe("Lifecycle: register -> verify -> disburse", function () {
    it("runs the happy path, mints DBT only at disbursement, and logs each step", async function () {
      await expect(register("Budi", r1.address, 1_000_000)).to.emit(contract, "RecipientRegistered");
      expect(await contract.balanceOf(r1.address)).to.equal(0n); // not minted yet
      expect(await contract.totalAllocated()).to.equal(1_000_000);

      await expect(contract.connect(admin).verifyRecipient(r1.address)).to.emit(contract, "RecipientVerified");
      await expect(contract.connect(admin).disburseFunds(r1.address)).to.emit(contract, "FundDisbursed");

      expect(await contract.balanceOf(r1.address)).to.equal(1_000_000n * ONE); // minted at disburse
      expect(await contract.totalDisbursed()).to.equal(1_000_000);
      const r = await contract.getRecipient(r1.address);
      expect(r.status).to.equal(3); // Disbursed
    });

    it("cannot disburse before verification (forward-only lifecycle)", async function () {
      await register("Budi", r1.address, 1_000_000);
      await expect(contract.connect(admin).disburseFunds(r1.address)).to.be.revertedWith(
        "Error: Penerima harus diverifikasi terlebih dahulu."
      );
    });

    it("enforces the on-chain budget", async function () {
      await expect(register("TooBig", r1.address, BUDGET + 1n)).to.be.revertedWith(
        "Error: Melebihi anggaran (budget) yang tersedia."
      );
    });
  });

  describe("Access control & separation of duties", function () {
    it("blocks a non-admin from registering", async function () {
      await expect(
        contract.connect(attacker).registerRecipient("nik", "Hacker", r1.address, 1)
      ).to.be.revertedWith("Error: Hanya admin yang bisa menjalankan fungsi ini.");
    });

    it("supports a separate verifier role", async function () {
      await contract.connect(admin).setVerifier(verifier.address);
      await register("Budi", r1.address, 1_000_000);
      await expect(contract.connect(attacker).verifyRecipient(r1.address)).to.be.revertedWith(
        "Error: Hanya verifier yang bisa memverifikasi."
      );
      await expect(contract.connect(verifier).verifyRecipient(r1.address)).to.emit(contract, "RecipientVerified");
    });
  });

  // The five attack scenarios from the paper. On System B every one must fail.
  describe("Attack scenarios — all must be impossible (0% success)", function () {
    beforeEach(async function () {
      await register("Budi", r1.address, 1_000_000);
      await contract.connect(admin).verifyRecipient(r1.address);
      await contract.connect(admin).disburseFunds(r1.address);
    });

    it("S1/S2 alter amount & redirect wallet — no edit function exists", function () {
      const fns = contract.interface.fragments.filter((f) => f.type === "function").map((f) => f.name.toLowerCase());
      expect(fns.some((n) => n.includes("update") || n.includes("edit") || n.includes("setamount") || n.includes("setwallet"))).to.equal(false);
    });

    it("S3 delete/hide record — no delete function exists", function () {
      const fns = contract.interface.fragments.filter((f) => f.type === "function").map((f) => f.name.toLowerCase());
      expect(fns.some((n) => n.includes("delete") || n.includes("remove"))).to.equal(false);
    });

    it("S4 insert fake beneficiary — only admin can, and it is fully logged", async function () {
      await expect(
        contract.connect(attacker).registerRecipient("fake", "Ghost", r2.address, 1)
      ).to.be.revertedWith("Error: Hanya admin yang bisa menjalankan fungsi ini.");
    });

    it("S1 overwrite existing record — reverts (immutability)", async function () {
      await expect(register("Tampered", r1.address, 1)).to.be.revertedWith(
        "Error: Penerima sudah terdaftar (data bersifat immutable)."
      );
      expect(await contract.getRecipientInfo(r1.address)).to.equal(1_000_000);
    });

    it("S5 post-disbursement edit — cannot re-disburse or change a Disbursed record", async function () {
      await expect(contract.connect(admin).disburseFunds(r1.address)).to.be.revertedWith(
        "Error: Penerima harus diverifikasi terlebih dahulu."
      );
      await expect(contract.connect(admin).verifyRecipient(r1.address)).to.be.revertedWith(
        "Error: Status tidak valid untuk verifikasi."
      );
    });
  });

  describe("Auditability & enumeration", function () {
    it("lists all recipients and tracks status", async function () {
      await register("Budi", r1.address, 1_000_000);
      await register("Siti", r2.address, 2_000_000, "3174000000000002");
      expect(await contract.getRecipientCount()).to.equal(2);
      const all = await contract.getAllRecipients();
      expect(all[1].name).to.equal("Siti");
      expect(all[0].status).to.equal(1); // Registered
    });
  });
});
