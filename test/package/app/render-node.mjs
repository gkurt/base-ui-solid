// Solid-only: no upstream counterpart (see ../README.md).
//
// The `compiled` mode's server render: plain Node, so `@solidjs/web` and the package resolve
// their `node` builds. Prints the result as JSON.
import { render } from './server.js';

process.stdout.write(JSON.stringify(render()));
