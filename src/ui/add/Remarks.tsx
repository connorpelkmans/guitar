import type { ReactNode } from 'react';
import type { Remark } from '../../app/importer/convert';
import { barList } from './save';

export function Remarks(props: { title: string; remarks: readonly Remark[] }): ReactNode {
  if (props.remarks.length === 0) return null;
  return (
    <div className="notice warn remarks" data-testid="remarks">
      <span className="mark" aria-hidden>!</span>
      <div className="grow">
        <b>{props.title}</b>
        <ul>{props.remarks.map((r) => <li key={r.text}>{r.bars.length ? `${r.text.replace(/\.$/, '')}${barList(r.bars)}.` : r.text}</li>)}</ul>
      </div>
    </div>
  );
}
