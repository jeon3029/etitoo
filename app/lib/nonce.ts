import { createContext, useContext } from "react";

// CSP nonce. 서버 렌더링 때만 값이 있고, 브라우저에서는 undefined다.
export const NonceContext = createContext<string | undefined>(undefined);

export function useNonce() {
  return useContext(NonceContext);
}
