import { cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { useApp } from '../state/store';
import { useThemeSkin } from './useThemeSkin';

vi.mock('../themes/mech/ui.css', () => ({}));

afterEach(() => {
  cleanup();
  useApp.setState((s) => ({ settings: { ...s.settings, theme: 'classic' } }));
  delete document.documentElement.dataset.theme;
});

test('names the carved theme on the document’s root', () => {
  renderHook(() => useThemeSkin());
  expect(document.documentElement.dataset.theme).toBe('classic');
});

test('names the machine theme when it is chosen, and follows a change back', () => {
  const { rerender } = renderHook(() => useThemeSkin());
  useApp.setState((s) => ({ settings: { ...s.settings, theme: 'mech' } }));
  rerender();
  expect(document.documentElement.dataset.theme).toBe('mech');
  useApp.setState((s) => ({ settings: { ...s.settings, theme: 'classic' } }));
  rerender();
  expect(document.documentElement.dataset.theme).toBe('classic');
});
