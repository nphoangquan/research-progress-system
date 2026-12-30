import { publicFileUrl } from '../../lib/files';

interface AvatarProps {
  name: string;
  src?: string | null;
  className?: string;
}

const TITLE = /^((PGS|GS|TS|ThS)\.\s*)+/;

/** "TS. Nguyễn Minh Đức" -> "Minh Đức" */
export const shortName = (name: string) =>
  name.trim().replace(TITLE, '').split(/\s+/).slice(-2).join(' ');

export default function Avatar({ name, src, className = '' }: AvatarProps) {
  if (src)
    return <img src={publicFileUrl(src)} alt="" className={`av object-cover ${className}`} />;

  const letters = shortName(name)
    .split(' ')
    .map(([first]) => first)
    .join('');
  return (
    <span aria-hidden className={`av ${className}`}>
      {letters.toLocaleUpperCase('vi')}
    </span>
  );
}
