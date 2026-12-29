# Match source maps to a release

Check the collector, site, release, exact generated script and frame
position. A map from a different build can resolve to a convincing wrong
line. Leave the frame unresolved unless the artifact matches.

For a local review, add this option to the existing Vite plugin. Substitute
a unique build name and align it with the approved event and request policies.

```ts
import type { RumPluginOptions } from '@iclens/rum/vite';
export const release = { name: 'checkout-42', upload: false } satisfies RumPluginOptions['release'];
```

Review `iclens-release/` outside public assets. Confirm the production output
has no public maps. An authorized owner can use **Send source maps** after
reviewing source disclosure. For approved automated uploads the build secret
is `ICLENS_RUM_UPLOAD_KEY`. Never put it in browser settings or a Vite public
variable. Halt release on upload failure. Test with a known synthetic error.
