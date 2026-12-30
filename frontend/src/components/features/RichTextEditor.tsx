import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import TextAlign from '@tiptap/extension-text-align';
import { TextStyle } from '@tiptap/extension-text-style';
import { Color } from '@tiptap/extension-color';
import Underline from '@tiptap/extension-underline';
import Strike from '@tiptap/extension-strike';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  Italic,
  List,
  ListOrdered,
  Palette,
  Redo,
  Strikethrough,
  Underline as UnderlineIcon,
  Undo,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useDropdown } from '../../hooks/useDropdown';

interface RichTextEditorProps {
  content: string;
  onChange: (content: string) => void;
  placeholder?: string;
}

/** Readable on the white page and on the dark one */
const COLORS = [
  ['#D0402B', 'Đỏ'],
  ['#B8650A', 'Cam'],
  ['#2F8A3E', 'Xanh lá'],
  ['#2F7DD1', 'Xanh dương'],
  ['#9B5DD6', 'Tím'],
  ['#7A7D84', 'Xám'],
];

interface ToolProps {
  label: string;
  icon: LucideIcon;
  onClick: () => void;
  isActive?: boolean;
  disabled?: boolean;
}

const Tool = ({ label, icon: Icon, onClick, isActive, disabled }: ToolProps) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    aria-pressed={isActive}
    aria-label={label}
    title={label}
    className="iconbtn aria-pressed:bg-gray-900 aria-pressed:text-white"
  >
    <Icon aria-hidden className="h-4 w-4" />
  </button>
);

const Gap = () => <span aria-hidden className="mx-1 h-5 w-px bg-gray-300" />;

export default function RichTextEditor({
  content,
  onChange,
  placeholder = 'Bắt đầu viết...',
}: RichTextEditorProps) {
  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        strike: false, // Disable default strike to use our extension
      }),
      TextStyle,
      Color,
      Underline,
      Strike,
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      Placeholder.configure({ placeholder }),
    ],
    content,
    onUpdate: ({ editor }) => onChange(editor.getHTML()),
    shouldRerenderOnTransaction: true, // the buttons show what the cursor stands in
  });
  const colors = useDropdown();

  if (!editor) return null;

  const run = () => editor.chain().focus();
  const level = ([1, 2, 3] as const).find((level) => editor.isActive('heading', { level }));
  const setColor = (color: string) => {
    run().setColor(color).run();
    colors.setIsOpen(false);
  };

  return (
    <div className="rounded-lg border border-gray-300 bg-white transition-colors focus-within:border-gray-900">
      <div
        role="toolbar"
        aria-label="Định dạng chữ"
        className="flex flex-wrap items-center gap-0.5 border-b border-gray-200 p-1.5"
      >
        <select
          aria-label="Cỡ chữ"
          className="h-[38px] rounded-lg bg-white px-2 font-medium text-gray-700 hover:bg-gray-50"
          value={level ?? 0}
          onChange={(e) => {
            const next = Number(e.target.value) as 0 | 1 | 2 | 3;
            if (next === 0) run().setParagraph().run();
            else run().setHeading({ level: next }).run();
          }}
        >
          <option value={0}>Chữ thường</option>
          <option value={1}>Tiêu đề lớn</option>
          <option value={2}>Tiêu đề vừa</option>
          <option value={3}>Tiêu đề nhỏ</option>
        </select>

        <div className="relative" {...colors.rootProps}>
          <button
            type="button"
            aria-haspopup="listbox"
            aria-expanded={colors.isOpen}
            aria-label="Màu chữ"
            title="Màu chữ"
            onClick={() => colors.setIsOpen(!colors.isOpen)}
            className="iconbtn"
          >
            <Palette aria-hidden className="h-4 w-4" />
          </button>
          {colors.isOpen && (
            <div className="pop raised !max-h-none !w-52">
              <div role="listbox" aria-label="Màu chữ">
                <button
                  type="button"
                  role="option"
                  tabIndex={-1}
                  aria-selected={!editor.getAttributes('textStyle').color}
                  onClick={() => {
                    run().unsetColor().run();
                    colors.setIsOpen(false);
                  }}
                  className="opt"
                >
                  Mặc định
                </button>
                {COLORS.map(([color, name]) => (
                  <button
                    key={color}
                    type="button"
                    role="option"
                    tabIndex={-1}
                    aria-selected={editor.isActive('textStyle', { color })}
                    onClick={() => setColor(color)}
                    className="opt !items-center"
                  >
                    <span className="h-4 w-4 rounded" style={{ background: color }} />
                    {name}
                  </button>
                ))}
              </div>
              <label className="flex items-center gap-2.5 px-2.5 py-1.5">
                <input
                  type="color"
                  defaultValue="#2F7DD1"
                  onChange={(e) => run().setColor(e.target.value).run()}
                  className="h-6 w-6 cursor-pointer bg-white"
                />
                Màu khác
              </label>
            </div>
          )}
        </div>

        <Gap />
        <Tool
          label="Đậm (Ctrl+B)"
          icon={Bold}
          onClick={() => run().toggleBold().run()}
          isActive={editor.isActive('bold')}
        />
        <Tool
          label="Nghiêng (Ctrl+I)"
          icon={Italic}
          onClick={() => run().toggleItalic().run()}
          isActive={editor.isActive('italic')}
        />
        <Tool
          label="Gạch chân (Ctrl+U)"
          icon={UnderlineIcon}
          onClick={() => run().toggleUnderline().run()}
          isActive={editor.isActive('underline')}
        />
        <Tool
          label="Gạch ngang"
          icon={Strikethrough}
          onClick={() => run().toggleStrike().run()}
          isActive={editor.isActive('strike')}
        />

        <Gap />
        {(
          [
            ['left', 'Căn trái', AlignLeft],
            ['center', 'Căn giữa', AlignCenter],
            ['right', 'Căn phải', AlignRight],
            ['justify', 'Căn đều', AlignJustify],
          ] as const
        ).map(([textAlign, label, icon]) => (
          <Tool
            key={textAlign}
            label={label}
            icon={icon}
            onClick={() => run().setTextAlign(textAlign).run()}
            isActive={editor.isActive({ textAlign })}
          />
        ))}

        <Gap />
        <Tool
          label="Danh sách dấu đầu dòng"
          icon={List}
          onClick={() => run().toggleBulletList().run()}
          isActive={editor.isActive('bulletList')}
        />
        <Tool
          label="Danh sách đánh số"
          icon={ListOrdered}
          onClick={() => run().toggleOrderedList().run()}
          isActive={editor.isActive('orderedList')}
        />

        <Gap />
        <Tool
          label="Hoàn tác (Ctrl+Z)"
          icon={Undo}
          onClick={() => run().undo().run()}
          disabled={!editor.can().undo()}
        />
        <Tool
          label="Làm lại (Ctrl+Y)"
          icon={Redo}
          onClick={() => run().redo().run()}
          disabled={!editor.can().redo()}
        />
      </div>
      <EditorContent editor={editor} />
    </div>
  );
}
