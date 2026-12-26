import type { ComponentChildren } from 'preact';
import { ICONS, type IconId } from './icons';
import { click } from './control';

export const Icon = ({ id, class: c = '', label }: { id: IconId; class?: string; label?: string }) => (
  <svg
    class={`icon ${c}`}
    viewBox="0 0 512 512"
    role={label ? 'img' : undefined}
    aria-label={label}
    aria-hidden={label ? undefined : 'true'}
  >
    <path d={ICONS[id]} fill="currentColor" />
  </svg>
);
export const Btn = ({
  kind = 'ivory',
  big,
  onClick,
  children,
  icon,
  disabled,
  title,
  back,
}: {
  kind?: 'sun' | 'ivory' | 'ink' | 'red' | 'ghost';
  big?: boolean;
  onClick: (e: MouseEvent) => void;
  children?: ComponentChildren;
  icon?: IconId;
  disabled?: boolean;
  title?: string;
  /** what B on a gamepad presses */ back?: boolean;
}) => (
  <button
    type="button"
    data-back={back ? '' : undefined}
    class={`btn ${kind}${big ? ' big' : ''}`}
    disabled={disabled}
    title={title}
    onClick={(e) => {
      click();
      onClick(e);
    }}
  >
    {icon && <Icon id={icon} />}
    {children && <span>{children}</span>}
  </button>
);
export const Key = ({ children }: { children: ComponentChildren }) => <kbd>{children}</kbd>;
/** Five squares, filled like ranks on a board. */
export const Rank = ({ n, of = 5, label }: { n: number; of?: number; label: string }) => (
  <div class="rank">
    <span>{label}</span>
    <i role="img" aria-label={`${n} of ${of}`}>
      {Array.from({ length: of }, (_, i) => (
        <b key={i} class={i < n ? 'on' : ''} />
      ))}
    </i>
  </div>
);
export const Coins = ({ n }: { n: number }) => (
  <span class="coins">
    <Icon id="coins" />
    {n.toLocaleString()}
  </span>
);
/** One number on the career and results pages. */
export const Tile = ({ icon, n, label }: { icon: IconId; n: string | number; label: string }) => (
  <li>
    <Icon id={icon} />
    <strong>{n}</strong>
    <span>{label}</span>
  </li>
);
/** Text with [key] markers turned into keycaps. */
export const Keyed = ({ text }: { text: string }) => (
  <>{text.split(/(\[[^\]]+\])/g).map((t, i) => (t.startsWith('[') ? <Key key={i}>{t.slice(1, -1)}</Key> : t))}</>
);
export const time = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
export const nth = (n: number) =>
  `${n}${n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th'}`;
