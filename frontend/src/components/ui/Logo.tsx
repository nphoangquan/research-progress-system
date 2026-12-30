import { useGeneralSettings } from '../../hooks/useGeneralSettings';

const SHORT_NAME = 'RPS';
const MAX_NAME = 20; // A longer name does not fit next to the menu

/** The line of a project's track that ends in a tick. An uploaded logo takes its place */
export default function Logo() {
  const { data: settings } = useGeneralSettings();
  const name = settings?.systemName ?? '';

  if (settings?.logoUrl) {
    return <img src={settings.logoUrl} alt={name} className="h-8 max-w-[160px] object-contain" />;
  }
  return (
    <span className="logo">
      <svg aria-hidden viewBox="0 0 27 18" fill="none">
        <circle cx="4" cy="9.5" r="2.6" fill="currentColor" />
        <path
          d="M4 9.5h7.2l4 5L23.6 3.6"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <b>{name && name.length <= MAX_NAME ? name : SHORT_NAME}</b>
    </span>
  );
}
