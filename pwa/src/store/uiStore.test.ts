import { describe, expect, it } from 'vitest';
import { useUiStore } from './uiStore';

describe('chat navigation', () => {
  it('opens the inbox with the selected conversation', () => {
    useUiStore.getState().openChat('case-123', 'Client: Alex');

    expect(useUiStore.getState()).toMatchObject({
      activeTab: 'inbox',
      activeChatId: 'case-123',
      activeChatTitle: 'Client: Alex',
    });

    useUiStore.getState().closeChat();
    useUiStore.getState().setActiveTab('cases');
  });
});
