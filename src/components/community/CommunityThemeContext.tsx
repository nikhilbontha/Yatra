'use client';

import React, { createContext, useContext } from 'react';

interface CommunityThemeContextValue {
  darkMode: boolean;
  toggleTheme: () => void;
}

const CommunityThemeContext = createContext<CommunityThemeContextValue>({
  darkMode: false,
  toggleTheme: () => {},
});

export const CommunityThemeProvider = CommunityThemeContext.Provider;

export function useCommunityTheme(): CommunityThemeContextValue {
  return useContext(CommunityThemeContext);
}
