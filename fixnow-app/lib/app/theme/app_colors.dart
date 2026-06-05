import 'package:flutter/material.dart';

class AppColors {
  // Brand Colors
  static const Color primaryBlue = Color(0xFF2563EB);
  static const Color secondaryOrange = Color(0xFFF97316);
  static const Color successGreen = Color(0xFF10B981);
  static const Color errorRed = Color(0xFFEF4444);
  
  // Neutral Colors
  static const Color background = Color(0xFFF8FAFC);
  static const Color textPrimary = Color(0xFF1F2937);
  static const Color textSecondary = Color(0xFF6B7280);
  static const Color white = Color(0xFFFFFFFF);
  static const Color darkBlue = Color(0xFF1E3A5F);
  
  // Additional Grays
  static const Color gray100 = Color(0xFFF3F4F6);
  static const Color gray200 = Color(0xFFE5E7EB);
  static const Color gray300 = Color(0xFFD1D5DB);
  static const Color gray400 = Color(0xFF9CA3AF);
  static const Color gray500 = Color(0xFF6B7280);
  static const Color gray600 = Color(0xFF4B5563);
  static const Color gray700 = Color(0xFF374151);
  static const Color gray800 = Color(0xFF1F2937);
  static const Color gray900 = Color(0xFF111827);
  
  // Transparent variants
  static Color primaryBlueLight = primaryBlue.withOpacity(0.1);
  static Color primaryBlueLighter = primaryBlue.withOpacity(0.05);
  static Color secondaryOrangeLight = secondaryOrange.withOpacity(0.1);
  static Color successGreenLight = successGreen.withOpacity(0.1);
  static Color errorRedLight = errorRed.withOpacity(0.1);
  
  // Shadows
  static const Color shadowColor = Colors.black;
  
  // Status colors for booking
  static const Color statusPending = Color(0xFFF59E0B); // Amber
  static const Color statusAccepted = Color(0xFF10B981); // Green
  static const Color statusCompleted = Color(0xFF2563EB); // Blue
  static const Color statusCancelled = Color(0xFFEF4444); // Red
}
