import type { ReactNode } from 'react';
import { Icon } from './Icon.tsx';

export function Hint({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="hinweis" role="status">
      <Icon name="achtung" size={26} />
      <div><strong>{title}</strong>{children && <p>{children}</p>}</div>
      {action}
    </div>
  );
}
