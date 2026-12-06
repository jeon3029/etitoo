// 브랜드·문의 정보. [확인 필요] 항목이라 사업자에게 받으면 여기만 채운다 (지시서 14번).
// null인 링크는 화면에 문구만 표시하고 링크를 달지 않는다.

export const BRAND = {
  name: "etitoo",
  tagline: "사주를 담은 팔찌",
  /** 키를 잊은 고객이 연락할 곳 (카카오톡 채널 등) */
  contactUrl: null as string | null,
  contactLabel: "etitoo 문의하기",
  /** 개인정보 처리방침 페이지 */
  privacyUrl: null as string | null,
  /** 쇼핑몰 (도메인 루트에서 이동할 곳) */
  shopUrl: null as string | null,
  instagramUrl: null as string | null,
};
