// Solid-only: server-rendered components for OTPFieldRoot.test.tsx (see
// test/ssr/ssrFixturesPlugin.ts).
import { OTPField as OTPFieldBase } from '..';

const OTP_LENGTH = 6;

type OTPFieldProps = Omit<OTPFieldBase.Root.Props, 'children' | 'length'>;

export function OTPField(props: OTPFieldProps) {
  return (
    <OTPFieldBase.Root length={OTP_LENGTH} {...props}>
      {Array.from({ length: OTP_LENGTH }, () => (
        <OTPFieldBase.Input />
      ))}
    </OTPFieldBase.Root>
  );
}
