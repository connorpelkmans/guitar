import type { ReactNode } from 'react';
import { Button } from '../bits';

export function PalmMuteStep(props: { onDone: () => void }): ReactNode {
  return <Button onClick={props.onDone}>Done</Button>;
}
