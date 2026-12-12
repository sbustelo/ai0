import { flatWorld, plainMedium } from './support.mjs';
import { conformance } from './conformance.mjs';

const { flat } = flatWorld().j0.ns('vfs.internal');

// The narrowest valid backend: text only, no rev, no mtime. Covers the branches memory never takes.
conformance('flat text-only', {
    make: () => flat.build(plainMedium()),
    limited: (maxValueBytes, maxTotalBytes) => flat.build(plainMedium(), { caps: { maxValueBytes, maxTotalBytes } })
});