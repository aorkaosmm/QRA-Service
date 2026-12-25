// 공개 안내 페이지 (GitHub Pages: Calendar-RPG 브랜치의 docs 폴더). 앱 · 스토어 등록정보에서 같은 주소를 쓴다.
export const SITE = 'https://aorkaosmm.github.io/QRA-Service';
/** 영어 화면에서는 같은 쪽의 영어 부분으로 */
const EN_HASH = typeof __EN !== 'undefined' && __EN ? '#en' : ''; // eslint-disable-line no-undef
export const PRIVACY_URL = `${SITE}/privacy/${EN_HASH}`;
export const TERMS_URL = `${SITE}/terms/${EN_HASH}`;
export const DELETE_URL = `${SITE}/delete-account/`;
