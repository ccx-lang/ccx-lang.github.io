import { defineCollection } from 'astro:content';
import { z } from 'astro/zod';
import { docsLoader } from '@astrojs/starlight/loaders';
import { docsSchema } from '@astrojs/starlight/schema';

export const collections = {
	docs: defineCollection({
		loader: docsLoader(),
		schema: docsSchema({
			extend: z.object({
				// Files in the ccx repository this page was derived from, e.g. "LANGUAGE.md#模块与名称".
				sources: z.array(z.string()).optional(),
				// The ccx commit those sources were read at, so drift can be checked later.
				sourceCommit: z.string().optional(),
			}),
		}),
	}),
};
