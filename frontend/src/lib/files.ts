import toast from 'react-hot-toast';
import api from './axios';

/** Types a browser can show safely. A page built by an uploader (HTML, SVG) must never open here. */
const VIEWABLE = [
  'application/pdf',
  'text/plain',
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
];

/** Address of a public file the API serves, such as an avatar. */
export const publicFileUrl = (path?: string) => path && `${api.defaults.baseURL}${path}`;

/** Private files need the login token, which a plain link cannot send. */
async function fetchFile(path: string, mimeType?: string): Promise<string> {
  const { data } = await api.get<Blob>(path, { responseType: 'blob', timeout: 0 });
  return URL.createObjectURL(new Blob([data], { type: mimeType ?? data.type }));
}

function showError(error: any) {
  toast.error(
    error.response?.status === 404
      ? 'Tệp không còn trên máy chủ'
      : error.response?.status === 403
        ? 'Bạn không có quyền mở tệp này'
        : 'Không thể tải tệp',
  );
}

export async function downloadFile(path: string, fileName: string): Promise<void> {
  try {
    const url = await fetchFile(path);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (error) {
    showError(error);
  }
}

/** Shows the file in a new tab, or downloads it when the browser cannot show that type. */
export async function viewFile(path: string, fileName: string, mimeType: string): Promise<void> {
  if (!VIEWABLE.includes(mimeType)) return downloadFile(path, fileName);
  const tab = window.open('', '_blank'); // before any await, or the popup blocker stops it
  if (!tab) return downloadFile(path, fileName);
  try {
    const url = await fetchFile(
      path,
      mimeType === 'text/plain' ? 'text/plain;charset=utf-8' : mimeType,
    );
    tab.location.href = url;
  } catch (error) {
    tab.close();
    showError(error);
  }
}
