import { Alert, Platform } from 'react-native';

// Only exists on web, so it isn't part of the React Native types
declare const window: {
  alert: (message: string) => void;
  confirm: (message: string) => boolean;
};

/**
 * React Native's Alert does nothing on web, so use the dialogs of the browser there.
 */
export function enableAlertsOnWeb(): void {
  if (Platform.OS !== 'web') return;

  Alert.alert = (title, message, buttons = []) => {
    const text = [title, message].filter(Boolean).join('\n\n');
    const cancel = buttons.find(button => button.style === 'cancel');
    const action = buttons.find(button => button.style !== 'cancel');

    if (!cancel) {
      window.alert(text);
      action?.onPress?.();
    } else if (window.confirm(text)) {
      action?.onPress?.();
    } else {
      cancel.onPress?.();
    }
  };
}
