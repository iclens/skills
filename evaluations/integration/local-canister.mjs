import { createRequire } from 'node:module';

export async function withCanister(bytes, check) {
  const { PocketIc, PocketIcServer } = createRequire(import.meta.url)('@dfinity/pic');
  const server = await PocketIcServer.start({ binPath: process.env.POCKET_IC_BIN, ttl: 60 });
  try {
    const pic = await PocketIc.create(server.getUrl());
    try {
      const canisterId = await pic.createCanister();
      const wasm = new Uint8Array(bytes);
      await pic.installCode({ canisterId, wasm });
      if (check) await check(pic, canisterId, wasm);
    } finally { await pic.tearDown(); }
  } finally { await server.stop(); }
}
