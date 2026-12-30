/** Lower case, without accents: "Nguyễn Đức" -> "nguyen duc" */
const plain = (text: string) =>
  text.normalize('NFD').replace(/\p{M}/gu, '').replace(/[đĐ]/g, 'd').toLowerCase();

/** Every word typed is somewhere in the text, in any order: "duc nguyen" finds "Nguyễn Minh Đức" */
export const getMatcher = (search: string) => {
  const words = plain(search).split(/\s+/).filter(Boolean);
  return (...texts: (string | null | undefined)[]) => {
    const text = plain(texts.filter(Boolean).join(' '));
    return words.every((word) => text.includes(word));
  };
};

/** Rows a list draws at once. More than this is not read, it is searched */
export const MAX_SHOWN = 50;
