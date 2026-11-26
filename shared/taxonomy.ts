// Built-in taxonomy. Seeded into the `categories` table by the setup wizard /
// `npm run worker seed`; after that you can add or edit categories,
// sub-categories, keywords and titles from the portal's Taxonomy page.

export interface CategorySeed {
  slug: string;
  name: string;
  parent?: string;
  keywords: string[]; // matched (whole-word, case-insensitive) against title / category / description
  titles?: string[];
  skills?: string[];
}

const c = (slug: string, name: string, keywords: string, titles = "", skills = "", parent?: string): CategorySeed => ({
  slug,
  name,
  parent,
  keywords: keywords.split(",").map((s) => s.trim()).filter(Boolean),
  titles: titles.split(",").map((s) => s.trim()).filter(Boolean),
  skills: skills.split(",").map((s) => s.trim()).filter(Boolean),
});

export const CATEGORY_SEED: CategorySeed[] = [
  c("accounting", "Accounting", "accountant,accounting,accounts payable,accounts receivable,general ledger,month-end,financial reporting,ifrs,gaap,reconciliation,chartered accountant,cpa,acca,cima",
    "Accountant,Senior Accountant,Staff Accountant,Management Accountant,Financial Accountant,Cost Accountant,Accounts Payable Specialist,Accounts Receivable Specialist,Chief Accountant,Accounting Manager,Financial Controller",
    "IFRS,GAAP,Reconciliation,Month-end close,QuickBooks,Xero,SAP FICO,Oracle Financials,NetSuite,Excel"),
  c("bookkeeping", "Bookkeeping", "bookkeeper,bookkeeping,quickbooks,xero,sage,payroll clerk,accounts clerk", "Bookkeeper,Accounts Clerk,Payroll Clerk,Virtual Bookkeeper", "QuickBooks,Xero,Sage,Payroll,Bank reconciliation", "accounting"),
  c("payroll", "Payroll", "payroll", "Payroll Specialist,Payroll Manager,Payroll Officer", "ADP,Payroll processing", "accounting"),
  c("finance", "Finance", "finance,financial analyst,fp&a,financial planning,treasury,controller,cfo,budgeting,forecasting,corporate finance,credit analyst",
    "Financial Analyst,FP&A Analyst,Finance Manager,Finance Director,Treasury Analyst,Credit Analyst,CFO,Finance Business Partner", "Financial modelling,Budgeting,Forecasting,Power BI,Excel,Variance analysis"),
  c("audit", "Audit & Assurance", "audit,auditor,internal audit,external audit,assurance,sox,internal control", "Auditor,Internal Auditor,External Auditor,Audit Senior,Audit Manager,IT Auditor", "Internal controls,SOX,Risk assessment,ISA"),
  c("taxation", "Taxation", "tax,taxation,vat,gst,transfer pricing,tax accountant,tax consultant,corporate tax,indirect tax", "Tax Accountant,Tax Consultant,Tax Manager,VAT Specialist,Transfer Pricing Analyst,Tax Associate", "VAT,Corporate tax,Tax compliance,Transfer pricing"),
  c("banking", "Banking", "bank,banking,teller,relationship manager,branch manager,loan officer,mortgage,retail banking,trade finance,kyc,aml", "Relationship Manager,Branch Manager,Loan Officer,KYC Analyst,AML Analyst,Trade Finance Officer,Bank Teller", "KYC,AML,Credit analysis,Trade finance"),
  c("insurance", "Insurance", "insurance,underwriter,underwriting,claims,actuary,actuarial,broker,reinsurance", "Underwriter,Claims Adjuster,Actuary,Insurance Broker,Claims Handler", "Underwriting,Claims handling,Actuarial modelling"),
  c("investment", "Investment & Capital Markets", "investment,portfolio,asset management,private equity,venture capital,equity research,hedge fund,wealth management,trading,trader,investment banking", "Investment Analyst,Portfolio Manager,Equity Research Analyst,Investment Banker,Wealth Manager,Trader", "Valuation,DCF,Bloomberg,CFA"),
  c("it", "Information Technology", "it support,helpdesk,help desk,system administrator,sysadmin,network engineer,it manager,infrastructure,service desk,desktop support,cybersecurity,security analyst,devops,cloud engineer",
    "IT Support Specialist,System Administrator,Network Engineer,IT Manager,Cloud Engineer,DevOps Engineer,Security Analyst,Service Desk Analyst", "Windows Server,Linux,Networking,Azure,AWS,Active Directory,ITIL"),
  c("cybersecurity", "Cybersecurity", "cybersecurity,cyber security,security engineer,soc analyst,penetration tester,infosec,information security", "Security Engineer,SOC Analyst,Penetration Tester,CISO", "SIEM,Penetration testing,ISO 27001", "it"),
  c("software", "Software Development", "software engineer,software developer,developer,programmer,full stack,full-stack,frontend,front-end,backend,back-end,web developer,mobile developer,ios,android,react,node.js,java,python developer,.net,golang,php",
    "Software Engineer,Full Stack Developer,Frontend Developer,Backend Developer,Mobile Developer,QA Engineer,Engineering Manager,CTO", "JavaScript,TypeScript,React,Node.js,Python,Java,C#,.NET,Go,SQL,AWS,Docker,Kubernetes"),
  c("qa", "QA & Testing", "qa engineer,quality assurance engineer,test engineer,tester,sdet,test automation", "QA Engineer,Test Automation Engineer,SDET", "Selenium,Cypress,Playwright", "software"),
  c("ai", "Artificial Intelligence", "ai engineer,machine learning,ml engineer,deep learning,llm,nlp,computer vision,artificial intelligence,generative ai,prompt engineer", "Machine Learning Engineer,AI Engineer,NLP Engineer,Computer Vision Engineer,AI Researcher", "PyTorch,TensorFlow,LLMs,NLP,MLOps"),
  c("data", "Data Science & Analytics", "data scientist,data analyst,data engineer,analytics,business intelligence,bi developer,data science,big data,sql analyst,power bi,tableau", "Data Analyst,Data Scientist,Data Engineer,BI Analyst,Analytics Manager", "SQL,Python,R,Power BI,Tableau,Spark,dbt"),
  c("engineering", "Engineering", "engineer,mechanical engineer,electrical engineer,civil engineer,chemical engineer,structural engineer,process engineer,maintenance engineer,mechatronics,hvac", "Mechanical Engineer,Electrical Engineer,Civil Engineer,Chemical Engineer,Process Engineer,Project Engineer", "AutoCAD,SolidWorks,MATLAB,PLC"),
  c("manufacturing", "Manufacturing & Production", "manufacturing,production,plant manager,factory,machine operator,quality control,lean,six sigma,assembly", "Production Manager,Plant Manager,Quality Control Inspector,Machine Operator,Production Supervisor", "Lean,Six Sigma,GMP,ISO 9001"),
  c("healthcare", "Healthcare & Medical", "nurse,nursing,doctor,physician,medical,clinical,healthcare,hospital,pharmacist,dentist,therapist,caregiver,radiographer,paramedic", "Registered Nurse,Physician,Medical Officer,Clinical Specialist,Physiotherapist,Pharmacist,Care Assistant", "Patient care,BLS,EMR"),
  c("medical_billing", "Medical Billing & Coding", "medical billing,medical coder,medical coding,rcm,revenue cycle,icd-10,cpt coding,credentialing,ar caller", "Medical Biller,Medical Coder,RCM Specialist,AR Caller,Credentialing Specialist", "ICD-10,CPT,HCPCS,Epic,RCM", "healthcare"),
  c("pharma", "Pharmaceuticals & Life Sciences", "pharmaceutical,pharma,clinical research,clinical trial,biotech,regulatory affairs,pharmacovigilance,life sciences,laboratory,lab technician", "Clinical Research Associate,Regulatory Affairs Specialist,Pharmacovigilance Officer,Medical Representative,Lab Technician", "GCP,GMP,Regulatory submissions"),
  c("hr", "Human Resources", "human resources,hr,recruiter,recruitment,talent acquisition,people operations,hrbp,compensation,benefits,learning and development", "HR Manager,HR Generalist,HR Business Partner,Recruiter,Talent Acquisition Specialist,People Operations Manager", "Recruitment,HRIS,Workday,Employee relations"),
  c("administration", "Administration & Office", "administrative,administrator,admin assistant,office manager,receptionist,secretary,executive assistant,personal assistant,data entry,clerk", "Administrative Assistant,Office Manager,Executive Assistant,Receptionist,Data Entry Clerk", "MS Office,Scheduling,Data entry"),
  c("management", "Management & Executive", "general manager,operations manager,managing director,ceo,coo,chief operating officer,chief executive,country manager,director of operations,business manager,program manager,project manager,pmo", "General Manager,Operations Manager,Project Manager,Program Manager,Managing Director,CEO,COO", "PMP,Prince2,Agile,Stakeholder management"),
  c("sales", "Sales & Business Development", "sales,account executive,business development,sales manager,account manager,sales representative,inside sales,bdr,sdr,key account", "Sales Executive,Account Executive,Business Development Manager,Account Manager,Sales Director,SDR", "CRM,Salesforce,B2B sales,Negotiation"),
  c("marketing", "Marketing & Communications", "marketing,digital marketing,seo,sem,ppc,content marketing,social media,brand manager,growth,communications,public relations,copywriter,email marketing", "Marketing Manager,Digital Marketing Specialist,SEO Specialist,Content Writer,Social Media Manager,Brand Manager,Growth Marketer", "SEO,Google Ads,Meta Ads,HubSpot,Content strategy"),
  c("logistics", "Logistics & Transportation", "logistics,warehouse,freight,shipping,transport,fleet,dispatcher,driver,courier,customs,forwarding", "Logistics Coordinator,Warehouse Manager,Freight Forwarder,Dispatcher,Fleet Manager,Driver", "WMS,Customs clearance,Freight"),
  c("supply_chain", "Supply Chain", "supply chain,demand planning,inventory,planner,s&op,materials", "Supply Chain Manager,Demand Planner,Inventory Analyst,Supply Planner", "SAP MM,Demand planning,Inventory management"),
  c("procurement", "Procurement & Purchasing", "procurement,purchasing,buyer,sourcing,vendor management,category manager,contracts manager", "Procurement Officer,Buyer,Purchasing Manager,Sourcing Specialist,Category Manager", "Sourcing,Negotiation,SAP Ariba"),
  c("construction", "Construction", "construction,site engineer,quantity surveyor,site manager,foreman,civil works,building,estimator,project engineer construction,mep", "Site Engineer,Quantity Surveyor,Construction Manager,Site Supervisor,Estimator", "AutoCAD,Primavera,MEP,QS"),
  c("real_estate", "Real Estate & Property", "real estate,property manager,property management,leasing,realtor,estate agent,facilities manager,facility management", "Property Manager,Leasing Consultant,Real Estate Agent,Facilities Manager", "Property management,Leasing"),
  c("legal", "Legal", "lawyer,legal,attorney,solicitor,paralegal,counsel,compliance officer,legal advisor,contract manager", "Lawyer,Legal Counsel,Paralegal,Compliance Officer,Legal Advisor", "Contract drafting,Compliance,Litigation"),
  c("compliance", "Risk & Compliance", "compliance,risk manager,risk analyst,governance,grc,regulatory", "Compliance Analyst,Risk Manager,GRC Analyst", "AML,GRC,Risk management", "legal"),
  c("education", "Education & Training", "teacher,lecturer,professor,tutor,instructor,education,teaching,school,curriculum,trainer,academic,esl", "Teacher,Lecturer,Tutor,Online Tutor,ESL Teacher,Corporate Trainer,Instructional Designer", "Lesson planning,Curriculum design,LMS"),
  c("research", "Research & Science", "research,researcher,scientist,postdoc,phd,research assistant,r&d,laboratory scientist", "Research Assistant,Research Scientist,Postdoctoral Researcher,R&D Engineer", "Research methods,Statistics"),
  c("customer_support", "Customer Support & Service", "customer service,customer support,call center,call centre,support agent,customer success,helpdesk agent,technical support,chat support,client service", "Customer Support Agent,Customer Success Manager,Call Center Agent,Technical Support Representative", "Zendesk,Intercom,CRM"),
  c("ecommerce", "E-commerce & Retail", "e-commerce,ecommerce,amazon,shopify,marketplace,retail,store manager,merchandiser,cashier,product listing", "E-commerce Manager,Amazon Account Manager,Shopify Developer,Store Manager,Merchandiser", "Shopify,Amazon Seller Central,WooCommerce"),
  c("hospitality", "Hospitality & Tourism", "hotel,hospitality,restaurant,chef,cook,waiter,barista,housekeeping,front desk,tourism,travel agent,event", "Hotel Manager,Chef,Front Desk Agent,Restaurant Manager,Travel Consultant,Event Coordinator", "Guest relations,F&B"),
  c("agriculture", "Agriculture & Environment", "agriculture,agronomist,farm,farming,horticulture,environmental,sustainability,forestry,veterinary,fisheries", "Agronomist,Farm Manager,Environmental Officer,Sustainability Manager", "Agronomy,ESG"),
  c("government", "Government & Public Sector", "government,public sector,civil service,federal,ministry,municipal,public administration,policy", "Policy Analyst,Program Analyst,Public Administrator", "Policy analysis"),
  c("ngo", "NGO & Non-profit", "ngo,non-profit,nonprofit,charity,humanitarian,development sector,un ,united nations,unicef,unhcr,undp,grant", "Program Officer,M&E Officer,Grants Manager,Humanitarian Coordinator", "M&E,Grant writing,Proposal writing"),
  c("consulting", "Consulting", "consultant,consulting,advisory,management consultant,strategy consultant,big four", "Management Consultant,Strategy Consultant,Business Consultant,Advisory Associate", "Strategy,Business analysis"),
  c("business_analysis", "Business Analysis & Product", "business analyst,product manager,product owner,scrum master,product management", "Business Analyst,Product Manager,Product Owner,Scrum Master", "Requirements,Agile,Jira"),
  c("design", "Design & Creative", "designer,graphic design,ui/ux,ux designer,ui designer,product designer,illustrator,video editor,animator,creative director,photographer", "Graphic Designer,UI/UX Designer,Product Designer,Video Editor,Motion Designer", "Figma,Adobe Photoshop,Illustrator,After Effects"),
  c("writing", "Writing, Content & Translation", "writer,content writer,copywriter,editor,translator,translation,proofreader,technical writer,journalist", "Content Writer,Copywriter,Technical Writer,Translator,Editor", "Copywriting,SEO writing,Translation"),
  c("freelancing", "Freelancing & Gigs", "freelance,freelancer,gig,contract-based,per project", "Freelance Accountant,Freelance Developer,Freelance Writer", ""),
  c("virtual_assistance", "Virtual Assistance", "virtual assistant,remote assistant,va,executive virtual assistant,admin va", "Virtual Assistant,Executive Virtual Assistant,Bookkeeping VA,E-commerce VA", "Calendar management,Email management,Google Workspace"),
  c("telecom", "Telecommunications", "telecom,telecommunications,rf engineer,5g,network planning", "RF Engineer,Telecom Engineer", ""),
  c("energy", "Energy, Oil & Gas", "oil and gas,oil & gas,energy,renewable,solar,wind,petroleum,drilling,power plant,utilities", "Petroleum Engineer,Solar Engineer,Energy Analyst", ""),
  c("aviation", "Aviation & Aerospace", "aviation,aerospace,pilot,cabin crew,aircraft,airline", "Pilot,Cabin Crew,Aircraft Engineer", ""),
  c("security_services", "Security & Safety", "security guard,security officer,hse,health and safety,safety officer", "HSE Officer,Safety Officer,Security Officer", "NEBOSH,HSE"),
  c("other", "Other / Emerging Fields", "", "", ""),
];

export const EMPLOYMENT_TYPES = [
  ["full_time", "Full-time"], ["part_time", "Part-time"], ["permanent", "Permanent"], ["contract", "Contract"], ["temporary", "Temporary"],
  ["freelance", "Freelance"], ["internship", "Internship"], ["apprenticeship", "Apprenticeship"], ["graduate_trainee", "Graduate Trainee"],
  ["seasonal", "Seasonal"], ["consultancy", "Consultancy"], ["project_based", "Project-based"], ["self_employed", "Self-employed"],
] as const;

export const WORK_ARRANGEMENTS = [
  ["remote", "Fully Remote"], ["worldwide_remote", "Worldwide Remote"], ["country_remote", "Country-restricted Remote"], ["anywhere", "Work from Anywhere"],
  ["hybrid", "Hybrid"], ["onsite", "On-site"], ["wfh", "Work from Home"], ["flexible", "Flexible Hours"], ["day_shift", "Day Shift"], ["night_shift", "Night Shift"],
] as const;

export const CAREER_LEVELS = [
  ["internship", "Internship"], ["fresh_graduate", "Fresh Graduate"], ["entry", "Entry Level"], ["junior", "Junior"], ["associate", "Associate"],
  ["mid", "Mid-Level"], ["senior", "Senior"], ["supervisor", "Supervisor"], ["team_lead", "Team Lead"], ["assistant_manager", "Assistant Manager"],
  ["manager", "Manager"], ["senior_manager", "Senior Manager"], ["head", "Head of Department"], ["director", "Director"], ["executive", "Executive / VP"], ["c_suite", "C-Suite"],
] as const;

export const EMPLOYER_TYPES = [
  ["direct", "Direct Employer"], ["agency", "Recruitment Agency"], ["startup", "Startup"], ["mnc", "MNC / Enterprise"], ["outsourcing", "Outsourcing / BPO"],
  ["government", "Government"], ["ngo", "NGO / Non-profit"], ["unknown", "Unknown"],
] as const;

export const EDUCATION_LEVELS = [
  ["high_school", "High School"], ["diploma", "Diploma / Associate"], ["bachelor", "Bachelor's"], ["master", "Master's / MBA"], ["phd", "PhD / Doctorate"],
  ["professional", "Professional Qualification"],
] as const;

export const CERTIFICATIONS = [
  "ACCA", "CPA", "CA", "CMA", "CIMA", "CFA", "CIA", "CISA", "FRM", "EA", "ICAEW", "ICAP", "CPA Australia", "CAT", "QuickBooks ProAdvisor", "Xero Advisor",
  "PMP", "PRINCE2", "CSM", "ITIL", "CISSP", "CEH", "CompTIA Security+", "AWS Certified", "Azure Certified", "Google Cloud Certified", "CCNA", "CCNP",
  "SHRM", "CIPD", "CSCP", "CIPS", "NEBOSH", "Six Sigma", "CPC", "CCS", "RHIT", "TEFL", "CELTA",
];

export const LANGUAGES = [
  "English", "Arabic", "French", "German", "Spanish", "Portuguese", "Italian", "Dutch", "Russian", "Chinese", "Mandarin", "Cantonese", "Japanese", "Korean",
  "Hindi", "Urdu", "Bengali", "Punjabi", "Turkish", "Persian", "Polish", "Swedish", "Norwegian", "Danish", "Finnish", "Greek", "Hebrew", "Malay",
  "Indonesian", "Thai", "Vietnamese", "Tagalog", "Romanian", "Czech", "Hungarian", "Ukrainian", "Swahili",
];

export const POSTED_WITHIN = [
  ["1", "Last 24 hours"], ["3", "Last 3 days"], ["7", "Last 7 days"], ["14", "Last 14 days"], ["30", "Last 30 days"],
] as const;

export const labelOf = (list: readonly (readonly [string, string])[], key: string) => list.find(([k]) => k === key)?.[1] ?? key;
