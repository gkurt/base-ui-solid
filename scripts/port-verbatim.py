"""Copy React-free upstream files into the mirrored layout.

Usage: python scripts/port-verbatim.py <upstream-root> <path> [<path> ...]
  <path> is relative to packages/, e.g. react/src/internals/reasons.ts or utils/src/clamp.ts.

Adds the "Port of" header and rewrites `@base-ui/utils/x` imports to `src/base-utils/x`.
Refuses files that import React (translate those by hand, see PORTING.md).
"""
import os
import re
import sys


def target_of(path: str) -> str:
    if path.startswith('utils/src/'):
        return os.path.join('src', 'base-utils', path[len('utils/src/'):])
    if path.startswith('react/src/'):
        return os.path.join('src', path[len('react/src/'):])
    raise SystemExit(f'unsupported path: {path}')


def main() -> None:
    root, paths = sys.argv[1], sys.argv[2:]
    for path in paths:
        source = open(os.path.join(root, 'packages', path), encoding='utf8').read()
        if re.search(r"from ['\"]react['\"]|from ['\"]react-dom['\"]|\bReact\.|\buse(Floating|FloatingRootContext)\(", source):
            raise SystemExit(f'{path} imports React: translate it by hand')
        target = target_of(path)
        os.makedirs(os.path.dirname(target), exist_ok=True)

        source = re.sub(r"(['\"])@base-ui/utils/([^'\"]+)(['\"])", lambda m: f"{m.group(1)}{rewrite_path(m.group(2), target)}{m.group(3)}", source)
        source = source.replace("'use client';\n", '')
        # @floating-ui/dom exports the same middleware and types as @floating-ui/react-dom.
        source = re.sub(r"(['\"])@floating-ui/react-dom(['\"])", r"\1@floating-ui/dom\2", source)
        with open(target, 'w', encoding='utf8', newline='\n') as out:
            out.write(f'// Port of packages/{path} (verbatim)\n{source}')
        print(f'{path} -> {target}')


def rewrite_path(module: str, target: str) -> str:
    dest = os.path.join('src', 'base-utils', module)
    rel = os.path.relpath(dest, os.path.dirname(target)).replace('\\', '/')
    return rel if rel.startswith('.') else './' + rel


if __name__ == '__main__':
    main()
