// Solid-only: server-rendered components for AvatarImage.test.tsx (see
// test/ssr/ssrFixturesPlugin.ts).
import { Avatar } from '..';

export function KeepMountedAvatar(props: { src: string; alt: string }) {
  return (
    <Avatar.Root>
      <Avatar.Image data-testid="image" keepMounted src={props.src} alt={props.alt} />
      <Avatar.Fallback>JD</Avatar.Fallback>
    </Avatar.Root>
  );
}

export function DefaultAvatar(props: { src: string; alt: string }) {
  return (
    <Avatar.Root>
      <Avatar.Image src={props.src} alt={props.alt} />
      <Avatar.Fallback>JD</Avatar.Fallback>
    </Avatar.Root>
  );
}
