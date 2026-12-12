cd ~/Omnix
: > .env
for k in OPENROUTER_API_KEY CLERK_PUBLISHABLE_KEY CLERK_SECRET_KEY DATABASE_URL; do
  read -rsp "$k: " v; echo
  if [ "$k" = DATABASE_URL ]; then v="${v%&channel_binding=require}"; fi
  printf '%s=%s\n' "$k" "$v" >> .env
  if [ "$k" = CLERK_PUBLISHABLE_KEY ]; then printf 'VITE_CLERK_PUBLISHABLE_KEY=%s\n' "$v" >> .env; fi
done
printf '%s\n' 'AI_INTEGRATIONS_OPENAI_API_KEY=_DUMMY_API_KEY_' 'AI_INTEGRATIONS_OPENAI_BASE_URL=https://api.openai.com/v1' 'PORT=8080' 'BASE_PATH=/' >> .env
chmod 600 .env
cut -d= -f1 .env
