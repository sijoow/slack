/** @type {import('next').NextConfig} */
export default {
  // mongodb / @slack/web-api 는 번들링하지 않고 런타임에서 require 한다
  serverExternalPackages: ["mongodb", "@slack/web-api", "@anthropic-ai/sdk"],
};
