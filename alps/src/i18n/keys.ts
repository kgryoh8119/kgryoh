// 指で操作する端末では、キーボードの案内（「（K キー）」「（Space）」など）を外して出す。英語の辞書でも、同じように外した形を引けるようにする
export const noKeys = (html: string) => html.replace(/（(?:[A-Z]|Space)(?: ?キー)?）/g, '');
export const noKeysEn = (en: string) => en.replace(/ ?\((?:[A-Z] key|Space)\)/g, '');
