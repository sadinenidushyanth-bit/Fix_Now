import AsyncStorage from '@react-native-async-storage/async-storage';
import api from './api.service';

const authService = {
  sendOTP: (phone) => api.post('/auth/send-otp', { phone }),
  
  verifyOTP: (phone, otp) => api.post('/auth/verify-otp', { phone, otp }),
  
  logout: () => api.post('/auth/logout'),
  
  getProfile: () => api.get('/auth/profile'),
  
  saveToken: async (token) => {
    await AsyncStorage.setItem('user_token', token);
  },
  
  getToken: async () => {
    return await AsyncStorage.getItem('user_token');
  },
  
  clearAuth: async () => {
    await AsyncStorage.multiRemove(['user_token', 'user_data']);
    // We also mark onboarding_done as true so they don't see it again after logout
    await AsyncStorage.setItem('onboarding_done', 'true');
  },
};

export default authService;