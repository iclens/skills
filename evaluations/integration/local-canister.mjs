import { createRequire } from 'node:module';

export async function withPocketIc(check) {
  const { PocketIc, PocketIcServer } = createRequire(import.meta.url)('@dfinity/pic');
  const server = await PocketIcServer.start({ binPath: process.env.POCKET_IC_BIN, ttl: 60 });
  try {
    const pic = await PocketIc.create(server.getUrl());
    try { await check(pic); } finally { await pic.tearDown(); }
  } finally { await server.stop(); }
}

export function withCanister(bytes, check) {
  return withPocketIc(async pic => {
    const canisterId = await pic.createCanister();
    const wasm = new Uint8Array(bytes);
    await pic.installCode({ canisterId, wasm });
    if (check) await check(pic, canisterId, wasm);
  });
}
