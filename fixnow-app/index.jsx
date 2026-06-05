import React, { useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  Animated,
  Dimensions,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { COLORS, TYPOGRAPHY, SHADOWS, LAYOUT } from './src/utils/theme';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

const TabItem = ({ isFocused, onPress, routeName }) => {
  const scaleAnim = useRef(new Animated.Value(1)).current;
  const dotOpacity = useRef(new Animated.Value(isFocused ? 1 : 0)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.spring(scaleAnim, {
        toValue: isFocused ? 1.05 : 1,
        useNativeDriver: true,
        friction: 8,
        tension: 40,
      }),
      Animated.timing(dotOpacity, {
        toValue: isFocused ? 1 : 0,
        duration: 200,
        useNativeDriver: true,
      }),
    ]).start();
  }, [isFocused]);

  const handlePressIn = () => {
    Animated.spring(scaleAnim, {
      toValue: 0.9,
      useNativeDriver: true,
    }).start();
  };

  const handlePressOut = () => {
    Animated.spring(scaleAnim, {
      toValue: isFocused ? 1.05 : 1,
      useNativeDriver: true,
    }).start();
  };

  const getIcon = () => {
    switch (routeName) {
      case 'HomeTab': return isFocused ? 'home' : 'home';
      case 'BookingsTab': return 'receipt-long';
      case 'WalletTab': return 'account-balance-wallet';
      case 'ProfileTab': return isFocused ? 'person' : 'person-outline';
      default: return 'help-outline';
    }
  };

  const getLabel = () => {
    switch (routeName) {
      case 'HomeTab': return 'Home';
      case 'BookingsTab': return 'Bookings';
      case 'WalletTab': return 'Wallet';
      case 'ProfileTab': return 'Profile';
      default: return routeName;
    }
  };

  return (
    <Pressable
      onPress={onPress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      style={styles.tabItem}
    >
      <Animated.View style={[styles.tabContent, { transform: [{ scale: scaleAnim }] }]}>
        <MaterialIcons
          name={getIcon()}
          size={24}
          color={isFocused ? COLORS.primaryBlue : '#9CA3AF'}
        />
        <Text style={[
          styles.label,
          { color: isFocused ? COLORS.primaryBlue : '#9CA3AF' }
        ]}>
          {getLabel()}
        </Text>
        <Animated.View style={[styles.dot, { opacity: dotOpacity }]} />
      </Animated.View>
    </Pressable>
  );
};

const CenterTab = ({ onPress }) => {
  const scaleAnim = useRef(new Animated.Value(1)).current;

  const handlePressIn = () => {
    Animated.spring(scaleAnim, {
      toValue: 0.85,
      useNativeDriver: true,
    }).start();
  };

  const handlePressOut = () => {
    Animated.spring(scaleAnim, {
      toValue: 1,
      useNativeDriver: true,
    }).start();
  };

  return (
    <Pressable
      onPress={onPress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      style={styles.centerTabWrapper}
    >
      <Animated.View style={[styles.centerCircle, { transform: [{ scale: scaleAnim }] }]}>
        <MaterialIcons name="smart-toy" size={26} color="white" />
        <View style={styles.notifDot} />
      </Animated.View>
    </Pressable>
  );
};

const BottomNavigation = ({ state, descriptors, navigation }) => {
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.container, { height: 70 + insets.bottom, paddingBottom: insets.bottom || 10 }]}>
      <View style={styles.tabsRow}>
        {state.routes.map((route, index) => {
          const isFocused = state.index === index;

          const onPress = async () => {
            const event = navigation.emit({
              type: 'tabPress',
              target: route.key,
              canPreventDefault: true,
            });

            if (!isFocused && !event.defaultPrevented) {
              await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              navigation.navigate(route.name);
            }
          };

          if (route.name === 'ChatTab') {
            return <CenterTab key={route.key} onPress={onPress} />;
          }

          return (
            <TabItem
              key={route.key}
              routeName={route.name}
              isFocused={isFocused}
              onPress={onPress}
            />
          );
        })}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    bottom: 0,
    width: SCREEN_WIDTH,
    backgroundColor: COLORS.white,
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: -2 },
        shadowOpacity: 0.08,
        shadowRadius: 16,
      },
      android: {
        elevation: 16,
      },
    }),
  },
  tabsRow: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingTop: 10,
  },
  tabItem: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  tabContent: { alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 10, fontFamily: 'Poppins_500Medium', marginTop: 4 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: COLORS.primaryBlue, marginTop: 4 },
  centerTabWrapper: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  centerCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: COLORS.primaryBlue,
    marginTop: -20,
    justifyContent: 'center',
    alignItems: 'center',
    ...Platform.select({
      ios: {
        shadowColor: COLORS.primaryBlue,
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.4,
        shadowRadius: 8,
      },
      android: {
        elevation: 8,
      },
    }),
  },
  notifDot: {
    position: 'absolute',
    top: 14,
    right: 14,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: COLORS.orange,
    borderWidth: 2,
    borderColor: COLORS.primaryBlue,
  },
});

export default BottomNavigation;