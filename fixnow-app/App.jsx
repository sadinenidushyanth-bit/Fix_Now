import React, { useEffect, useState, useRef, useCallback } from 'react';
import PropTypes from 'prop-types';
import { View, Text, StyleSheet, AppState, Animated, Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Provider } from 'react-redux';
import { NavigationContainer, DefaultTheme } from '@react-navigation/native';
import { 
  useFonts, 
  Poppins_400Regular, 
  Poppins_500Medium, 
  Poppins_600SemiBold, 
  Poppins_700Bold,
  Poppins_800ExtraBold
} from '@expo-google-fonts/poppins';
import * as SplashScreen from 'expo-splash-screen';
import NetInfo from '@react-native-community/netinfo';
import Toast, { BaseToast, ErrorToast } from 'react-native-toast-message';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { store } from './src/store';
import AppNavigator, { linking } from './src/navigation/AppNavigator';
import { navigationRef } from './src/navigation/NavigationService';
import { COLORS, TYPOGRAPHY, SHADOWS } from './src/utils/theme';
import Button from './src/components/Button';

SplashScreen.preventAutoHideAsync();

/**
 * Error Boundary component to catch JavaScript errors in child components
 * and display a fallback UI.
 * 
 * @component
 */
class ErrorBoundary extends React.Component {
  state = { hasError: false };
  static getDerivedStateFromError() { return { hasError: true }; }
  componentDidCatch(error, errorInfo) { console.error('JS Error:', error, errorInfo); }
  render() {
    if (this.state.hasError) {
      return (
        <View style={styles.errorContainer}>
          <Text style={styles.errorTitle}>Something went wrong.</Text>
          <Text style={styles.errorSubtitle}>Please restart the app to continue.</Text>
          <Button label="Restart" onPress={() => this.setState({ hasError: false })} />
        </View>
      );
    }
    return this.props.children;
  }
}

/**
 * PropTypes for ErrorBoundary component.
 * 
 * @type {Object}
 */
ErrorBoundary.propTypes = {
  children: PropTypes.node.isRequired,
};

/**
 * Deep Linking Configuration
 */
const deepLinkingConfig = {
  prefixes: ['fixnow://'],
  config: {
    screens: {
      HomeStack: {
        screens: {
          Booking: 'booking/:id',
          Tracking: 'track/:id',
        },
      },
    },
  },
};

/**
 * Custom Toast Configuration
 */
const toastConfig = {
  success: (props) => (
    <BaseToast
      {...props}
      style={{ borderLeftColor: COLORS.successGreen, height: 70, borderLeftWidth: 5 }}
      contentContainerStyle={{ paddingHorizontal: 15 }}
      text1Style={{ fontSize: 15, fontFamily: 'Poppins_600SemiBold', color: COLORS.textPrimary }}
      text2Style={{ fontSize: 13, fontFamily: 'Poppins_400Regular', color: COLORS.textSecondary }}
    />
  ),
  error: (props) => (
    <ErrorToast
      {...props}
      style={{ borderLeftColor: COLORS.errorRed, height: 70, borderLeftWidth: 5 }}
      text1Style={{ fontSize: 15, fontFamily: 'Poppins_600SemiBold', color: COLORS.textPrimary }}
      text2Style={{ fontSize: 13, fontFamily: 'Poppins_400Regular', color: COLORS.textSecondary }}
    />
  ),
};

const navTheme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    background: COLORS.background,
    primary: COLORS.primaryBlue,
  },
};

/**
 * Main Application entry point.
 * Handles font loading, state persistence, network connectivity, and navigation.
 *
 * @returns {React.JSX.Element|null} The rendered application or null if fonts are not loaded.
 */
export default function App() {
  const [isOffline, setIsOffline] = useState(false);
  const offlineAnim = useRef(new Animated.Value(-100)).current;

  const [fontsLoaded] = useFonts({
    Poppins_400Regular,
    Poppins_500Medium,
    Poppins_600SemiBold,
    Poppins_700Bold,
    Poppins_800ExtraBold,
  });

  // Handle App State (Foreground/Background)
  useEffect(() => {
    const subscription = AppState.addEventListener('change', nextAppState => {
      if (nextAppState === 'active') {
        // logic to refresh auth token
        console.log('App in foreground: refreshing session');
      } else if (nextAppState === 'background') {
        // logic to persist current state
        console.log('App in background: saving state');
      }
    });
    return () => subscription.remove();
  }, []);

  // Handle Network Connectivity
  useEffect(() => {
    const unsubscribe = NetInfo.addEventListener(state => {
      const offline = !state.isConnected;
      setIsOffline(offline);
      
      Animated.timing(offlineAnim, {
        toValue: offline ? 0 : -100,
        duration: 300,
        useNativeDriver: true,
      }).start();
    });
    return () => unsubscribe();
  }, []);

  const onLayoutRootView = useCallback(async () => {
    if (fontsLoaded) {
      await SplashScreen.hideAsync();
    }
  }, [fontsLoaded]);

  if (!fontsLoaded) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <Provider store={store}>
        <SafeAreaProvider onLayout={onLayoutRootView}>
          <ErrorBoundary>
            {/* Offline Banner */}
            <Animated.View style={[styles.offlineBanner, { transform: [{ translateY: offlineAnim }] }]}>
              <MaterialIcons name="wifi-off" size={20} color="white" />
              <Text style={styles.offlineText}>No Internet Connection</Text>
            </Animated.View>

            <NavigationContainer 
              ref={navigationRef} 
              linking={deepLinkingConfig}
              theme={navTheme}
            >
              <StatusBar 
                style="auto" 
                translucent={true} 
                backgroundColor="transparent"
              />
              <AppNavigator />
            </NavigationContainer>
            
            <Toast config={toastConfig} />
          </ErrorBoundary>
        </SafeAreaProvider>
      </Provider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  offlineBanner: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: Platform.OS === 'ios' ? 90 : 70,
    backgroundColor: COLORS.errorRed,
    zIndex: 9999,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: Platform.OS === 'ios' ? 40 : 20,
    ...SHADOWS.medium,
  },
  offlineText: {
    color: COLORS.white,
    fontFamily: 'Poppins_500Medium',
    fontSize: 14,
    marginLeft: 10,
  },
  errorContainer: {
    flex: 1,
    backgroundColor: COLORS.background,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 30,
  },
  errorTitle: {
    ...TYPOGRAPHY.h1,
    marginBottom: 10,
  },
  errorSubtitle: {
    ...TYPOGRAPHY.body,
    color: COLORS.textSecondary,
    textAlign: 'center',
    marginBottom: 30,
  },
});

/** 
 * Helper for MaterialIcons used in offline banner 
 * (since standard component is imported elsewhere)
 */
import { MaterialIcons } from '@expo/vector-icons';