// Deploys the DanaBantuan contract and publishes its address + ABI to the shared/
// directory so that BOTH the Next.js dashboard and the experiment harness can pick it
// up automatically — no copy-pasting addresses like in the Remix-only PoC.

const hre = require("hardhat");
const fs = require("fs");
const path = require("path");

async function main() {
  const network = hre.network.name;
  const [deployer] = await hre.ethers.getSigners();

  console.log(`\n>> Deploying DanaBantuan to network: ${network}`);
  console.log(`>> Deployer (becomes contract admin): ${deployer.address}`);

  const balance = await hre.ethers.provider.getBalance(deployer.address);
  console.log(`>> Deployer balance: ${hre.ethers.formatEther(balance)} ETH`);

  // Fund the on-chain program budget generously so demos/experiments never hit the cap
  // (1e15 whole units of Rupiah — far above any experiment's total allocation).
  const INITIAL_BUDGET = 1_000_000_000_000_000n;
  const DanaBantuan = await hre.ethers.getContractFactory("DanaBantuan");
  const contract = await DanaBantuan.deploy(INITIAL_BUDGET);
  await contract.waitForDeployment();

  const address = await contract.getAddress();
  const deployTx = contract.deploymentTransaction();
  const receipt = deployTx ? await deployTx.wait() : null;

  console.log(`\n✅ DanaBantuan deployed at: ${address}`);
  if (receipt) {
    console.log(`   Deploy tx hash : ${receipt.hash}`);
    console.log(`   Gas used       : ${receipt.gasUsed.toString()}`);
  }

  // Read the compiled ABI from Hardhat's artifacts.
  const artifact = await hre.artifacts.readArtifact("DanaBantuan");

  // Publish everything the frontend/experiment need into shared/.
  const sharedDir = path.join(__dirname, "..", "..", "shared");
  fs.mkdirSync(sharedDir, { recursive: true });

  const chainId = Number((await hre.ethers.provider.getNetwork()).chainId);
  const deployment = {
    network,
    chainId,
    address,
    admin: deployer.address,
    deployTxHash: receipt ? receipt.hash : null,
    deployBlock: receipt ? receipt.blockNumber : 0, // audit-log viewer scans from here
    tokenName: "Dana Bantuan Token",
    tokenSymbol: "DBT",
    tokenDecimals: 18,
    deployedAt: new Date().toISOString(),
    abi: artifact.abi,
  };

  // Network-specific file (so local + sepolia deployments can coexist)...
  const perNetworkFile = path.join(sharedDir, `deployment.${network}.json`);
  fs.writeFileSync(perNetworkFile, JSON.stringify(deployment, null, 2));

  // ...and a "latest" pointer the apps read by default.
  const latestFile = path.join(sharedDir, "deployment.latest.json");
  fs.writeFileSync(latestFile, JSON.stringify(deployment, null, 2));

  // Standalone ABI file (handy for imports).
  fs.writeFileSync(
    path.join(sharedDir, "DanaBantuan.abi.json"),
    JSON.stringify(artifact.abi, null, 2)
  );

  // If the dashboard exists, publish the deployment into its public/ folder so the
  // frontend can fetch it at runtime with no manual address copy-pasting.
  const webPublic = path.join(__dirname, "..", "..", "web", "public");
  if (fs.existsSync(webPublic)) {
    fs.writeFileSync(path.join(webPublic, "deployment.json"), JSON.stringify(deployment, null, 2));
    console.log(`   web/public/deployment.json`);
  }

  console.log(`\n📁 Wrote deployment info to:`);
  console.log(`   ${perNetworkFile}`);
  console.log(`   ${latestFile}`);

  if (network === "sepolia") {
    console.log(`\n🔎 View on Etherscan: https://sepolia.etherscan.io/address/${address}`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
