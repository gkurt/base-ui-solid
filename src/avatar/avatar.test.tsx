import { render, waitFor } from '@solidjs/testing-library';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Avatar } from './index';

describe('Avatar', () => {
  let behaviour: 'load' | 'error' = 'load';
  const OriginalImage = window.Image;
  beforeEach(() => {
    (window as any).Image = class {
      onload?: () => void;
      onerror?: () => void;
      set src(_: string) {
        setTimeout(() => (behaviour === 'load' ? this.onload?.() : this.onerror?.()));
      }
    };
  });
  afterEach(() => {
    window.Image = OriginalImage;
  });

  it('shows the image once loaded and hides the fallback', async () => {
    behaviour = 'load';
    const onStatus = vi.fn();
    const { queryByRole, queryByText } = render(() => (
      <Avatar.Root>
        <Avatar.Image src="a.png" alt="Ada" onLoadingStatusChange={onStatus} />
        <Avatar.Fallback>AL</Avatar.Fallback>
      </Avatar.Root>
    ));
    expect(queryByText('AL')).toBeInTheDocument();
    await waitFor(() => expect(queryByRole('img')).toHaveAttribute('alt', 'Ada'));
    expect(queryByText('AL')).toBeNull();
    expect(onStatus).toHaveBeenLastCalledWith('loaded');
  });

  it('keeps the fallback on error and honours delay', async () => {
    behaviour = 'error';
    const { queryByRole, queryByText } = render(() => (
      <Avatar.Root>
        <Avatar.Image src="broken.png" />
        <Avatar.Fallback delay={20}>AL</Avatar.Fallback>
      </Avatar.Root>
    ));
    expect(queryByText('AL')).toBeNull();
    await waitFor(() => expect(queryByText('AL')).toBeInTheDocument());
    expect(queryByRole('img')).toBeNull();
  });
});
