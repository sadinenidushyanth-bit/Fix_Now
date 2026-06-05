import React from 'react';
import { View, StyleSheet, Pressable } from 'react-native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createStackNavigator, CardStyleInterpolators } from '@react-navigation/stack';
import { MaterialIcons } from '@expo/vector-icons';

import { COLORS, SHADOWS, LAYOUT } from '../utils/theme';

// Screen Imports
import HomeScreen from '../screens/HomeScreen';
import BookingsScreen from '../screens/BookingsScreen';
import ChatScreen from '../screens/ChatScreen';
import WalletScreen from '../screens/WalletScreen';
import ProfileScreen from '../screens/ProfileScreen';
// import ProviderListScreen from '../screens/ProviderListScreen'; // This import is commented out or removed
import ProviderProfileScreen from '../screens/ProviderProfileScreen';
import BookingScreen from '../screens/BookingScreen';
import TrackingScreen from '../screens/TrackingScreen';
import PartsApprovalScreen from '../screens/PartsApprovalScreen';
import PaymentScreen from '../screens/PaymentScreen';
import RatingScreen from '../screens/RatingScreen';

import ProviderListScreen from '../screens/ProviderListScreen'; // Moved to correct path
const Tab = createBottomTabNavigator();
const Stack = createStackNavigator();

const TabIcon = ({ name, color, focused }) => (
  <View style={styles.iconContainer}>
    <MaterialIcons name={name} size={26} color={color} />
    {focused && <View style={styles.dotIndicator} />}
  </View>
);

const CenterTabButton = ({ children, onPress }) => (
  <Pressable onPress={onPress} style={styles.centerButtonContainer}>
    <View style={styles.centerButton}>{children}</View>
  </Pressable>
);

const MainTabs = () => {
  return (
    <Tab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarShowLabel: false,
        tabBarStyle: styles.tabBar,
        tabBarActiveTintColor: COLORS.primaryBlue,
        tabBarInactiveTintColor: COLORS.textSecondary,
      }}
    >
      <Tab.Screen 
        name="HomeTab" 
        component={HomeScreen} 
        options={{ tabBarIcon: (props) => <TabIcon name="home" {...props} /> }} 
      />
      <Tab.Screen 
        name="BookingsTab" 
        component={BookingsScreen} 
        options={{ tabBarIcon: (props) => <TabIcon name="event-note" {...props} /> }} 
      />
      <Tab.Screen 
        name="ChatTab" 
        component={ChatScreen} 
        options={{
          tabBarButton: (props) => <CenterTabButton {...props} />,
          tabBarIcon: () => <MaterialIcons name="chat" size={30} color={COLORS.white} />,
        }} 
      />
      <Tab.Screen 
        name="WalletTab" 
        component={WalletScreen} 
        options={{ tabBarIcon: (props) => <TabIcon name="account-balance-wallet" {...props} /> }} 
      />
      <Tab.Screen 
        name="ProfileTab" 
        component={ProfileScreen} 
        options={{ tabBarIcon: (props) => <TabIcon name="person" {...props} /> }} 
      />
    </Tab.Navigator>
  );
};

const HomeNavigator = () => {
  return (
    <Stack.Navigator
      screenOptions={{
        headerShown: false,
        cardStyleInterpolator: CardStyleInterpolators.forHorizontalIOS,
      }}
    >
      <Stack.Screen name="MainTabs" component={MainTabs} />
      <Stack.Screen name="ProviderList" component={ProviderListScreen} />
      <Stack.Screen name="ProviderProfile" component={ProviderProfileScreen} />
      <Stack.Screen name="Booking" component={BookingScreen} />
      <Stack.Screen name="Tracking" component={TrackingScreen} />
      <Stack.Screen name="PartsApproval" component={PartsApprovalScreen} />
      <Stack.Screen name="Payment" component={PaymentScreen} />
      <Stack.Screen name="Rating" component={RatingScreen} />
    </Stack.Navigator>
  );
};

const styles = StyleSheet.create({
  tabBar: {
    position: 'absolute',
    height: LAYOUT.bottomNavHeight,
    backgroundColor: COLORS.white,
    borderTopWidth: 0,
    ...SHADOWS.medium,
  },
  iconContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    top: 10,
  },
  dotIndicator: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: COLORS.primaryBlue,
    marginTop: 4,
  },
  centerButtonContainer: {
    top: -20,
    justifyContent: 'center',
    alignItems: 'center',
    ...SHADOWS.large,
  },
  centerButton: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: COLORS.primaryBlue,
    justifyContent: 'center',
    alignItems: 'center',
  },
});

export default HomeNavigator;