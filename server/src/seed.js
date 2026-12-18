import 'dotenv/config';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import User from './models/User.js';
import Product from './models/Product.js';
import Guide from './models/Guide.js';

const mongoUri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/affiliatehub';
const products = [
  ['Hostinger','hostinger','Web Hosting','Fast, affordable hosting for growing websites','Hostinger combines LiteSpeed hosting, a polished control panel, and competitive introductory pricing.','From $2.99/mo','30-day money-back guarantee',4.8,"Editor's Choice",['Excellent price-to-performance','Free domain on qualifying plans','24/7 multilingual support'],['Renewal rates increase','Lowest tiers have limited resources'],[['Storage','50 GB NVMe'],['Bandwidth','Unmetered'],['Support','24/7 live chat'],['Uptime','99.9% SLA']]],
  ['Namecheap','namecheap','Web Hosting','Domains, hosting, and security with transparent pricing','Namecheap offers straightforward domain management and practical hosting and security products.','Domains from $8.88/yr','Money-back guarantee varies by product',4.6,'Best Domains',['Broad domain catalog','Easy DNS management','Competitive introductory pricing'],['Renewal costs vary','Support varies by plan'],[['Domains','400+ TLDs'],['Hosting','Shared, VPS & WordPress'],['Support','24/7 live chat'],['Security','SSL and VPN options']]],
  ['Shopify','shopify','E-Commerce','Launch and scale a polished online store','Shopify provides hosting, payments, inventory, checkout, and a mature app ecosystem.','From $29/mo','3-day trial, then $1 for 3 months',4.9,'Best for Ecommerce',['Complete commerce platform','Huge app ecosystem','Strong multi-channel selling'],['Apps add cost','Advanced reporting costs more'],[['Themes','Free and premium'],['Payments','Built-in Shopify Payments'],['Support','24/7'],['Channels','Online, POS, and social']]],
  ['NordVPN','nordvpn','VPN & Security','Fast privacy protection across every device','NordVPN combines a large server network, threat protection, and apps for major platforms.','From $3.09/mo','30-day money-back guarantee',4.7,'Top Security Pick',['Fast global network','Threat protection included','Cross-platform apps'],['Discount plans can auto-renew','Lowest prices require long terms'],[['Servers','7,000+ across 118 countries'],['Devices','Up to 10'],['Privacy','Audited no-logs policy'],['Support','24/7 live chat']]],
  ['Jasper AI','jasper-ai','AI Tools','Brand-aware AI for marketing teams','Jasper provides brand voice controls, marketing templates, campaigns, and team collaboration.','From $39/mo','Free trial availability varies',4.5,'Best for Teams',['Strong brand voice controls','Useful campaign workflows','Team collaboration'],['Higher than basic writers','Output needs editorial review'],[['Languages','30+'],['Integrations','Browser and workflows'],['Collaboration','Shared brand assets'],['Features','Writing and campaigns']]],
  ['Systeme.io','systeme-io','Marketing','Funnels, email, and courses in one budget-friendly suite','Systeme.io bundles funnels, email automation, courses, and affiliate management.','Free plan available','Free plan with no credit card',4.7,'Best Value',['Generous free plan','Email and automation included','Course hosting available'],['Limited design flexibility','Advanced needs require larger tiers'],[['Funnels','Included'],['Email','Included'],['Courses','Included'],['Affiliates','Built in']]],
  ['Brevo','brevo','Marketing','Email marketing and CRM for growing teams','Brevo provides email campaigns, automation, CRM, SMS, and transactional messaging.','Free plan available','Free plan with no credit card',4.6,'Best for Automation',['Strong automation workflows','Built-in CRM','Free entry tier'],['Daily sending limits','Some features cost extra'],[['Email','Campaigns and automation'],['CRM','Built in'],['Channels','Email, SMS, chat'],['Transactions','API and SMTP']]],
  ['Notion','notion','Productivity','One connected workspace for docs, projects, and knowledge','Notion combines documents, databases, wikis, and project views for individuals and teams.','Free plan available','Free plan for individuals',4.8,'Top Productivity Pick',['Flexible databases','Strong docs experience','Polished collaboration'],['Large workspaces need structure','Advanced automations are limited'],[['Pages','Unlimited on free plans'],['Databases','Included'],['Collaboration','Real-time'],['AI','Optional add-on']]]
];

const productDocs = products.map(([name,slug,category,tagline,description,pricingText,freeTrialText,rating,badgeText,pros,cons,specs]) => ({ name,slug,category,tagline,description,pricingText,freeTrialText,rating,badgeText,pros,cons,specs:specs.map(([label,value]) => ({label,value})),billingCycle:'Monthly / Annual',commissionNote:'Replace with the actual affiliate network rate',affiliateUrl:`https://example.com/ref/${slug}`,isFeatured:true,isPublished:true }));

const guides = [
  {title:'Best Web Hosting for Small Businesses',slug:'best-web-hosting-small-business',category:'Web Hosting',summary:'Compare price, speed, support, and long-term value across top hosting platforms.',readTimeMinutes:8,contentMarkdown:'# Best Web Hosting for Small Businesses\n\nChoosing hosting means balancing launch cost, performance, support, and how much work you want to handle yourself.\n\n## What to prioritize\n\nLook for NVMe storage, 24/7 support, clear renewal pricing, one-click migration, and a control panel your team can operate confidently.\n\n## Our recommendation\n\nFor most new business websites, **Hostinger** offers the strongest blend of speed and introductory value. **Namecheap** is a strong alternative when domains and hosting are managed together.\n\n## Renewal and growth\n\nCheck renewal pricing before purchase and choose resources that leave room for traffic spikes.'},
  {title:'How to Choose a VPN for Travel and Remote Work',slug:'best-vpn-travel-remote-work',category:'VPN & Security',summary:'A practical checklist for privacy, speed, streaming access, and device coverage.',readTimeMinutes:7,contentMarkdown:'# How to Choose a VPN for Travel and Remote Work\n\nA VPN should protect public Wi-Fi use without making everyday browsing slower or more complicated.\n\n## Key features\n\nFavor audited no-logs policies, modern protocols, enough device connections, and broad app support.\n\n## Our recommendation\n\n**NordVPN** is an excellent all-rounder for frequent travelers thanks to its global network and cross-platform apps.'},
  {title:'The Practical Guide to Building an Online Store',slug:'practical-guide-building-online-store',category:'E-Commerce',summary:'Essential platform features, costs, and workflows for launching an ecommerce brand.',readTimeMinutes:9,contentMarkdown:'# The Practical Guide to Building an Online Store\n\nYour ecommerce platform should make product setup, checkout, fulfillment, and growth predictable.\n\n## What matters most\n\nPrioritize reliable checkout, mobile design, analytics, payment options, inventory workflows, and the real cost of apps.\n\n## Start with Shopify\n\n**Shopify** is the safest all-in-one starting point for most brands because it combines hosting, payments, themes, support, and a mature app ecosystem.'}
];

async function main() {
  await mongoose.connect(mongoUri);
  const configuredEmail = process.env.ADMIN_EMAIL?.toLowerCase().trim();
  const configuredPassword = process.env.ADMIN_PASSWORD;
  if (configuredEmail || configuredPassword) {
    if (!configuredEmail || !configuredPassword) throw new Error('Admin bootstrap requires both ADMIN_EMAIL and ADMIN_PASSWORD.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(configuredEmail)) throw new Error('ADMIN_EMAIL must be a valid email address.');
    if (configuredPassword.length < 12) throw new Error('ADMIN_PASSWORD must contain at least 12 characters.');
    const passwordHash = await bcrypt.hash(configuredPassword, 12);
    await User.findOneAndUpdate({email:configuredEmail},{email:configuredEmail,passwordHash,role:'admin'},{upsert:true,new:true,setDefaultsOnInsert:true});
  } else {
    const existingAdmin = await User.exists({role:'admin'});
    if (!existingAdmin) throw new Error('No administrator exists. Set ADMIN_EMAIL and ADMIN_PASSWORD for the explicit bootstrap.');
  }
  for (const product of productDocs) await Product.findOneAndUpdate({slug:product.slug},product,{upsert:true,new:true,setDefaultsOnInsert:true});
  const all = await Product.find({slug:{ $in:productDocs.map(p => p.slug)}});
  const ids = Object.fromEntries(all.map(p => [p.slug,p._id]));
  const links = [['hostinger','namecheap'],['nordvpn'],['shopify','systeme-io','brevo']];
  for (let i = 0; i < guides.length; i++) await Guide.findOneAndUpdate({slug:guides[i].slug},{...guides[i],featuredProductIds:links[i].map(slug=>ids[slug]).filter(Boolean)},{upsert:true,new:true,setDefaultsOnInsert:true});
  console.log(`Seeded ${products.length} products and ${guides.length} guides. Administrator configuration verified.`);
  await mongoose.disconnect();
}
main().catch(async error => { console.error(error); await mongoose.disconnect().catch(()=>{}); process.exit(1); });
