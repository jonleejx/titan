"use client";

import { createContext, use } from "react";

/**
 * On around the post that leads a feed. Its picture is the largest thing on
 * the first screen, so the parts of the post ask for theirs with the HTML and
 * not after every script (#1459).
 */
export const LeadPost = createContext(false);

export const useLeadPost = () => use(LeadPost);
