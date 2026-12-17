import { createContext, useContext, useState, type ReactNode } from 'react';

const Ctx = createContext<{ title: string; setTitle: (t: string) => void }>({ title: '', setTitle: () => undefined });

export function PageTitleProvider({ children }: { children: ReactNode }) {
  const [title, setTitle] = useState('');
  return <Ctx.Provider value={{ title, setTitle }}>{children}</Ctx.Provider>;
}

export const usePageTitle = () => useContext(Ctx).title;
export const usePageTitleSetter = () => useContext(Ctx).setTitle;
