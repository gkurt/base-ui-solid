// Solid-only tests for the port of packages/react/src/utils/popups/portal/FloatingPortal.tsx and
// FloatingPortalLite.tsx. Upstream covers them through the component Portal suites, which are not
// ported yet.
import { describe, expect, it } from 'vitest';
import { untrack } from 'solid-js';
import { render, screen, flush } from 'test-utils';
import { signal } from '../../../base-utils/signal';
import { FloatingPortal, usePortalContext } from './FloatingPortal';
import { FloatingPortalLite } from './FloatingPortalLite';

describe('FloatingPortal', () => {
  it('renders its children into a portal node appended to the body', () => {
    render(() => (
      <div data-testid="app">
        <FloatingPortal>
          <span data-testid="content">content</span>
        </FloatingPortal>
      </div>
    ));

    const content = screen.getByTestId('content');
    const portalNode = content.parentElement!;
    expect(portalNode).toHaveAttribute('data-base-ui-portal');
    expect(portalNode.id).not.toBe('');
    expect(portalNode.parentElement).toBe(document.body);
    expect(screen.getByTestId('app')).not.toContainElement(content);
  });

  it('applies props, class and style to the portal node', () => {
    render(() => (
      <FloatingPortal id="custom" class="portal" data-testid="portal" style={{ color: 'red' }}>
        <span data-testid="content" />
      </FloatingPortal>
    ));

    const portalNode = screen.getByTestId('portal');
    expect(portalNode.id).toBe('custom');
    expect(portalNode).toHaveClass('portal');
    expect(portalNode.style.color).toBe('red');
    expect(portalNode).toContainElement(screen.getByTestId('content'));
  });

  it('renders into a container element', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);

    render(() => (
      <FloatingPortal container={container}>
        <span data-testid="content" />
      </FloatingPortal>
    ));

    expect(screen.getByTestId('content').parentElement!.parentElement).toBe(container);
    container.remove();
  });

  it('renders into a container ref set by a later sibling', async () => {
    const containerRef = { current: null as HTMLElement | null };
    render(() => (
      <div>
        <FloatingPortal container={containerRef}>
          <span data-testid="content" />
        </FloatingPortal>
        <div
          data-testid="container"
          ref={(el) => {
            containerRef.current = el;
          }}
        />
      </div>
    ));

    // The empty ref is retried before paint.
    await Promise.resolve();
    flush();
    expect(screen.getByTestId('container')).toContainElement(screen.getByTestId('content'));
  });

  it('waits for an explicitly `null` container', () => {
    const [container, setContainer] = signal<HTMLElement | null>(null);
    const element = document.createElement('div');
    document.body.appendChild(element);

    render(() => (
      <FloatingPortal container={container()}>
        <span data-testid="content" />
      </FloatingPortal>
    ));
    expect(screen.queryByTestId('content')).toBe(null);

    setContainer(element);
    flush();
    expect(element).toContainElement(screen.getByTestId('content'));

    setContainer(null);
    flush();
    expect(screen.queryByTestId('content')).toBe(null);
    element.remove();
  });

  it('moves the portal node when the container changes', () => {
    const first = document.createElement('div');
    const second = document.createElement('div');
    document.body.append(first, second);
    const [container, setContainer] = signal<HTMLElement>(first);

    render(() => (
      <FloatingPortal container={container()}>
        <span data-testid="content" />
      </FloatingPortal>
    ));
    const content = screen.getByTestId('content');
    expect(first).toContainElement(content);

    setContainer(second);
    flush();
    expect(second).toContainElement(content);
    expect(screen.getByTestId('content')).toBe(content);
    first.remove();
    second.remove();
  });

  it('provides its portal node to the content, and nests child portals inside it', () => {
    let outerNode: HTMLElement | null = null;
    function ReadContext() {
      const context = usePortalContext();
      // `portalNode` is a reactive getter; read it once for the assertion.
      outerNode = untrack(() => context?.portalNode ?? null);
      return null;
    }

    render(() => (
      <FloatingPortal data-testid="outer">
        <ReadContext />
        <FloatingPortal data-testid="inner">
          <span data-testid="content" />
        </FloatingPortal>
      </FloatingPortal>
    ));

    const outer = screen.getByTestId('outer');
    expect(outerNode).toBe(outer);
    expect(outer).toContainElement(screen.getByTestId('inner'));
  });

  it('is not a portal context outside a portal', () => {
    let context: ReturnType<typeof usePortalContext> | undefined;
    function ReadContext() {
      context = usePortalContext();
      return null;
    }
    render(() => <ReadContext />);
    expect(context).toBe(null);
  });
});

describe('FloatingPortalLite', () => {
  it('renders its children into a portal node in the body', () => {
    render(() => (
      <div data-testid="app">
        <FloatingPortalLite>
          <span data-testid="content" />
        </FloatingPortalLite>
      </div>
    ));

    const portalNode = screen.getByTestId('content').parentElement!;
    expect(portalNode).toHaveAttribute('data-base-ui-portal');
    expect(portalNode.parentElement).toBe(document.body);
    expect(document.querySelectorAll('[data-base-ui-focus-guard]')).toHaveLength(0);
  });

  it('renders into a container element', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    render(() => (
      <FloatingPortalLite container={container}>
        <span data-testid="content" />
      </FloatingPortalLite>
    ));
    expect(container).toContainElement(screen.getByTestId('content'));
    container.remove();
  });
});
