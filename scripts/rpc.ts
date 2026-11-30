import { JsonRpcApiProvider } from "ethers";
import { spawn } from "node:child_process";
// curl honors HTTPS_PROXY, including developer environments with restricted egress.
export class CurlRpcProvider extends JsonRpcApiProvider {
  readonly url: string;
  constructor(url: string) {
    super(undefined, {
      batchMaxCount: 1,
      cacheTimeout: -1,
      pollingInterval: 1500,
    });
    this.url = url;
    this._start();
  }
  async _send(payload) {
    const result = await new Promise<string>((resolve, reject) => {
      const child = spawn("curl", [
        "-fsS",
        "--max-time",
        "45",
        "-H",
        "Content-Type: application/json",
        "--data-binary",
        "@-",
        this.url,
      ]);
      let response = "",
        error = "";
      child.stdout.on("data", (b) => (response += b));
      child.stderr.on("data", (b) => (error += b));
      child.on("error", reject);
      child.on("close", (code) =>
        code === 0
          ? resolve(response)
          : reject(Error("RPC transport: " + error)),
      );
      child.stdin.end(JSON.stringify(payload));
    });
    const parsed = JSON.parse(result);
    return Array.isArray(parsed) ? parsed : [parsed];
  }
}
