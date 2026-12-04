// src/context/AuthContext.js
import React, { createContext, useState, useEffect, useContext, useRef } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import apiClient, { onUnauthorized } from '../api/client';
import { registerDevicePushToken, unregisterDevicePushToken } from '../notifications/push';
import { TRIAL_MODE } from '../config';

const AuthContext = createContext(null);

// Trial build: one stable id per browser/install, generated once and kept in
// storage, so the server can map every submission to a distinct tester
// (guest-xxxxxxxx) without any login UI.
function generateDeviceId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  // Insecure contexts (plain-HTTP LAN testing) have no crypto.randomUUID.
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    const v = ch === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function AuthProvider({ children }) {
  const [student, setStudent] = useState(null); // { id, fullName, studentNumber, program, schoolYear, mustChangePassword }
  const [isLoading, setIsLoading] = useState(true);

  // Latest-session mirror for the 401 handler below: it is registered once,
  // so a plain `student` capture would go stale, and client.js wipes the
  // stored session *before* firing listeners, so storage can't be read
  // there either. `isGuest` survives every setStudent (fresh login objects
  // carry it, updates spread it).
  const studentRef = useRef(null);
  useEffect(() => {
    studentRef.current = student;
  }, [student]);

  // On app start, check if we have a saved session
  useEffect(() => {
    loadStoredSession();

    // Any API 401 (expired/invalid token) clears the session. In the trial
    // build a guest silently gets a fresh guest session instead of being
    // dropped on the login screen; a real session (hidden sign-in path)
    // still logs out.
    const unsubscribe = onUnauthorized(() => {
      if (TRIAL_MODE && studentRef.current?.isGuest) {
        loginAsGuest().catch(() => setStudent(null));
      } else {
        setStudent(null);
      }
    });
    return unsubscribe;
  }, []);

  async function loadStoredSession() {
    try {
      const token = await AsyncStorage.getItem('authToken');
      const studentJson = await AsyncStorage.getItem('studentData');
      if (token && studentJson) {
        setStudent(JSON.parse(studentJson));
        registerDevicePushToken();
        return;
      }
      // Trial build with no saved session: boot straight into a guest
      // account so the tester never sees a login screen.
      if (TRIAL_MODE) {
        await loginAsGuest();
      }
    } catch (err) {
      console.error('Failed to load stored session:', err);
    } finally {
      setIsLoading(false);
    }
  }

  // Trial build: get-or-create this device's guest account on the server
  // (idempotent — the same device id always maps to the same guest) and
  // store the session exactly like a regular login.
  async function loginAsGuest() {
    let deviceId = await AsyncStorage.getItem('trialDeviceId');
    if (!deviceId) {
      deviceId = generateDeviceId();
      await AsyncStorage.setItem('trialDeviceId', deviceId);
    }

    const response = await apiClient.post('/Auth/guest', { deviceId });
    const { token, ...studentData } = response.data;

    await AsyncStorage.setItem('authToken', token);
    await AsyncStorage.setItem('studentData', JSON.stringify(studentData));

    setStudent(studentData);
    registerDevicePushToken();
    return studentData;
  }

  async function login(identifier, password) {
    const response = await apiClient.post('/Auth/login', {
      identifier,
      password,
    });

    const { token, ...studentData } = response.data;

    await AsyncStorage.setItem('authToken', token);
    await AsyncStorage.setItem('studentData', JSON.stringify(studentData));

    setStudent(studentData);
    registerDevicePushToken();
    return studentData;
  }

  async function loginWithGoogle(idToken) {
    const response = await apiClient.post('/Auth/google', {
      idToken,
    });

    const { token, ...studentData } = response.data;

    await AsyncStorage.setItem('authToken', token);
    await AsyncStorage.setItem('studentData', JSON.stringify(studentData));

    setStudent(studentData);
    registerDevicePushToken();
    return studentData;
  }

  async function logout() {
    await unregisterDevicePushToken();
    await AsyncStorage.removeItem('authToken');
    await AsyncStorage.removeItem('studentData');
    setStudent(null);
  }

  // Call this after a successful password change so the app
  // stops routing to the ChangePassword screen
  async function clearMustChangePassword() {
    if (!student) return;
    const updated = { ...student, mustChangePassword: false };
    await AsyncStorage.setItem('studentData', JSON.stringify(updated));
    setStudent(updated);
  }

  async function changePassword(currentPassword, newPassword) {
    await apiClient.post('/Auth/change-password', {
      currentPassword,
      newPassword,
    });

    // Backend doesn't return the student object here, so just
    // update our local copy and persist it
    if (!student) return;
    const updated = { ...student, mustChangePassword: false };
    await AsyncStorage.setItem('studentData', JSON.stringify(updated));
    setStudent(updated);
  }

  return (
    <AuthContext.Provider
      value={{ student, isLoading, login, loginWithGoogle, loginAsGuest, logout, changePassword, clearMustChangePassword }}
    >
      {children}
    </AuthContext.Provider>
  );
  
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}