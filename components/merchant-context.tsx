"use client";
import { createContext, useContext } from "react";
const Tenant = createContext("");
export const TenantProvider = Tenant.Provider;
export const useMerchantId = () => useContext(Tenant);
