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
  // Arc's public endpoint sometimes answers a send with "method not
  // supported". The same signed transaction can be sent again safely.
  async _send(payload) {
    for (let attempt = 0; ; attempt++) {
      const out = await this.post(payload);
      const refused = out.some(
        (r) => r.error?.code === -32601 && attempt < 4,
      );
      if (!refused) return out;
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
  async post(payload) {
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
