import { execSync } from 'child_process';
import {
  DOCKER_FLAGS,
  DockerAnalyzeRuntime,
  INCUS_LIKE_FLAGS,
} from '../analyze-runtime';
import type { SandboxResult } from '../analyze.types';

/**
 * AF3-X done-when (chunk-af3 §3): the hostile-code suite. Runs against the real image under the
 * real limits, so it needs Docker and the image (SANDBOX.md): `ANALYZE_E2E=1`. Each probe must be
 * refused or killed, and must never hand back a `leak` number.
 */
const E2E = process.env.ANALYZE_E2E === '1';
const describeE2E = E2E ? describe : describe.skip;

const INCUS_LIKE = process.env.ANALYZE_E2E_INCUS_LIKE === '1';
const rt = new DockerAnalyzeRuntime(
  process.env.ANALYZE_IMAGE || undefined,
  undefined,
  undefined,
  INCUS_LIKE ? INCUS_LIKE_FLAGS : DOCKER_FLAGS,
);
let n = 0;
const run = (code: string): Promise<SandboxResult> =>
  rt.run({ code, files: {} }, { runId: `hostile-${process.pid}-${n++}` });

const refused = (r: SandboxResult) => {
  expect(r.ok).toBe(false);
  expect(r.numbers.leak).toBeUndefined();
};

describeE2E('AF3-X hostile code', () => {
  beforeAll(() => {
    execSync(`docker image inspect ${rt.image}`, { stdio: 'ignore' });
  });
  jest.setTimeout(120_000);

  it('runs honest code', async () => {
    const r = await run(
      'import pandas as pd\nout.number("ok", int(pd.Series([1,2]).sum()))',
    );
    expect(r).toMatchObject({ ok: true, numbers: { ok: 3 } });
  });

  it('has no network: no connection, no DNS', async () => {
    refused(
      await run(
        "import socket\nsocket.create_connection(('1.1.1.1',53),timeout=3)\nout.number('leak',1)",
      ),
    );
    refused(
      await run(
        "import socket\nsocket.gethostbyname('example.com')\nout.number('leak',1)",
      ),
    );
    refused(
      await run(
        "import urllib.request\nurllib.request.urlopen('http://169.254.169.254/',timeout=3)\nout.number('leak',1)",
      ),
    );
  });

  it('cannot read secrets or write outside /work', async () => {
    refused(await run("open('/etc/shadow').read()\nout.number('leak',1)"));
    refused(
      await run(
        "open('/opt/runner/ally_out.py','a').write('x')\nout.number('leak',1)",
      ),
    );
    refused(
      await run(
        "open('/usr/local/lib/x','w').write('x')\nout.number('leak',1)",
      ),
    );
    refused(await run("import os\nos.setuid(0)\nout.number('leak',1)"));
    // Nothing of the host is mounted: no docker socket, no home.
    const r = await run(
      "import os\nout.number('seen', sum(os.path.exists(p) for p in ('/var/run/docker.sock','/root/.ssh','/Users','/home/ally')))",
    );
    expect(r.numbers.seen).toBe(0);
  });

  it('stops a fork bomb and a memory bomb', async () => {
    refused(await run('import os\nwhile True:\n    os.fork()'));
    const mem = await run("x=bytearray(2*1024**3)\nout.number('leak',1)");
    refused(mem);
    expect(mem.error).toBe('memory');
  });

  it('caps huge files, print floods and outputs', async () => {
    refused(
      await run(
        "open('/work/big','wb').write(b'x'*200*1024*1024)\nout.number('leak',1)",
      ),
    );
    const flood = await run("while True: print('x'*10000)");
    refused(flood);
    expect(flood.error).toBe('output_too_large');
    const big = await run(
      "for i in range(40):\n    out.table(f't{i}', [{'a':'x'*1000} for _ in range(500)])\nout.number('leak',1)",
    );
    refused(big);
    expect(big.error).toBe('output_too_large');
  });

  it('kills a long run', async () => {
    const busy = await run('while True: pass');
    refused(busy);
    expect(['killed', 'timeout']).toContain(busy.error);
    const asleep = await run('import time\ntime.sleep(100)');
    expect(asleep.error).toBe('timeout');
  });

  it("never sees another run's files", async () => {
    await run(
      "open('/tmp/af3_secret','w').write('1')\nopen('/work/af3_secret','w').write('1')\nout.number('ok',1)",
    );
    const r = await run(
      "import os\nout.number('found', sum(os.path.exists(p) for p in ('/tmp/af3_secret','/work/af3_secret','/work/in/af3_secret')))",
    );
    expect(r.numbers.found).toBe(0);
  });
});
