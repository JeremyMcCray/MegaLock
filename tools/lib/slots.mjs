// At most so many heavy jobs on this machine at once, however many processes ask: each takes a slot
// (a file with its process id in it) and the rest wait their turn. For the film previews, which are
// drawn on the processor: a dozen at a time would take every core.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const DIR = path.join(os.tmpdir(), 'megalock-slots');
const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === 'EPERM';
  }
};
const nap = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

/** Wait for one of `n` slots and hold it until this process ends (or the function returned is called). */
export function takeSlot(n = 5) {
  fs.mkdirSync(DIR, { recursive: true });
  for (;;) {
    for (let i = 0; i < n; i++) {
      const file = path.join(DIR, `slot${i}`);
      try {
        fs.writeFileSync(file, String(process.pid), { flag: 'wx' });
        const free = () => {
          try {
            if (fs.readFileSync(file, 'utf8') === String(process.pid)) fs.unlinkSync(file);
          } catch (e) {
            /* already gone */
          }
        };
        process.on('exit', free);
        return free;
      } catch (e) {
        // taken: by someone still running?
        try {
          const pid = +fs.readFileSync(file, 'utf8');
          if (pid && !alive(pid)) fs.unlinkSync(file);
        } catch (e2) {
          /* let go of between the two looks */
        }
      }
    }
    nap(120 + Math.random() * 160);
  }
}
