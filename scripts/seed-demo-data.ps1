# Demo data seed - 5 client companies, a mix of quotations and invoices.
#
#   powershell -ExecutionPolicy Bypass -File scripts\seed-demo-data.ps1
#
# Uses the running API (default http://localhost:4000/api) so numbering,
# GST calculation, snapshots and totals follow the real application rules.
# Safe to re-run: customers match by name, quotations by reference number,
# and invoices by notes.

param(
  [string]$BaseUrl = 'http://localhost:4000/api'
)

$ErrorActionPreference = 'Stop'

function Invoke-Api {
  param(
    [string]$Method,
    [string]$Path,
    $Body = $null
  )
  $call = @{ Method = $Method; Uri = "$BaseUrl$Path"; ContentType = 'application/json' }
  if ($null -ne $Body) { $call.Body = ($Body | ConvertTo-Json -Depth 12 -Compress) }
  Invoke-RestMethod @call
}

$customers = @(
  @{
    name = 'Sunrise Interiors Pvt Ltd'; contactPerson = 'Rohit Malhotra'; mobile = '9820011223'
    email = 'accounts@sunriseinteriors.in'; gstRegistered = 'YES'; gstin = '27AAECS1234A1Z5'
    customerType = 'B2B'; billingAddress = '14, Linking Road, Bandra West'; state = 'Maharashtra'
    stateCode = '27'; city = 'Mumbai'; pincode = '400050'; notes = 'Interior fit-out client'
  },
  @{
    name = 'Bengaluru Techworks LLP'; contactPerson = 'Ananya Rao'; mobile = '9845012345'
    email = 'finance@bengalurutechworks.in'; gstRegistered = 'YES'; gstin = '29AABCB5678B1Z2'
    customerType = 'B2B'; billingAddress = '7th Floor, Prestige Tech Park, Kadubeesanahalli'
    state = 'Karnataka'; stateCode = '29'; city = 'Bengaluru'; pincode = '560103'; notes = 'SaaS product team'
  },
  @{
    name = 'Chennai Fabrics & Co'; contactPerson = 'Karthik Subramanian'; mobile = '9840098765'
    email = 'purchase@chennaifabrics.in'; gstRegistered = 'YES'; gstin = '33AACCC9012C1Z9'
    customerType = 'B2B'; billingAddress = '22, T Nagar Main Road'; state = 'Tamil Nadu'
    stateCode = '33'; city = 'Chennai'; pincode = '600017'; notes = 'Textile and uniform supplier'
  },
  @{
    name = 'Ahmedabad Polymers Pvt Ltd'; contactPerson = 'Meera Shah'; mobile = '9825098765'
    email = 'orders@ahmedabadpolymers.in'; gstRegistered = 'YES'; gstin = '24AADCA3456D1Z4'
    customerType = 'B2B'; billingAddress = 'Plot 45, GIDC Phase II, Vatva'; state = 'Gujarat'
    stateCode = '24'; city = 'Ahmedabad'; pincode = '382445'; notes = 'Industrial polymer buyer'
  },
  @{
    name = 'Pune Design Studio'; contactPerson = 'Aditya Kulkarni'; mobile = '9822012345'
    email = 'hello@punedesignstudio.in'; gstRegistered = 'NO'; gstin = $null
    customerType = 'B2B'; billingAddress = 'FC Road, Shivajinagar'; state = 'Maharashtra'
    stateCode = '27'; city = 'Pune'; pincode = '411005'; notes = 'Branding and design studio'
  }
)

Write-Host 'Creating client companies...'
$existingCustomers = (Invoke-Api -Method GET -Path '/customers?limit=100').items
$customerIds = @{}
foreach ($c in $customers) {
  $match = $existingCustomers | Where-Object { $_.name -eq $c.name } | Select-Object -First 1
  if ($match) {
    $customerIds[$c.name] = $match.id
    Write-Host "  = $($c.name) (already exists)"
  } else {
    $created = Invoke-Api -Method POST -Path '/customers' -Body $c
    $customerIds[$c.name] = $created.id
    Write-Host "  + $($c.name)"
  }
}

$quotations = @(
  @{
    customer = 'Sunrise Interiors Pvt Ltd'; status = 'SENT'; date = '2026-11-18'; validUntil = '2026-12-18'
    subject = 'Corporate office interior proposal'; projectName = 'Bandra HQ rollout'
    referenceNumber = 'PO-2026-118'; overallDiscountType = 'PERCENT'; overallDiscountValue = 5
    template = 'modern'; pdfLanguage = 'EN'; paymentTerms = '40% advance, balance on handover'
    deliveryTimeline = '6 weeks'; warranty = '12 months on workmanship'
    notes = 'Site measurements confirmed on 15 Nov.'; terms = 'Prices valid for 30 days.'
    items = @(
      @{ name = 'Modular workstations'; description = '1200mm workstations with cable management'; hsnSac = '940310'; unit = 'NOS'; quantity = 24; rate = 12500; discountPct = 5; gstRate = 18 },
      @{ name = 'False ceiling work'; description = 'Gypsum board with cove lighting'; hsnSac = '995411'; unit = 'SQFT'; quantity = 1800; rate = 145; gstRate = 18 },
      @{ name = 'Ergonomic chairs (optional)'; description = 'Mesh-back task chairs'; hsnSac = '940130'; unit = 'NOS'; quantity = 24; rate = 6500; gstRate = 18; isOptional = $true; includeInTotal = $false }
    )
    charges = @(
      @{ name = 'Installation & site supervision'; amount = 25000; isTaxable = $true; gstRate = 18 },
      @{ name = 'Transport'; amount = 8000; isTaxable = $false; gstRate = 0 }
    )
  },
  @{
    customer = 'Bengaluru Techworks LLP'; status = 'SENT'; date = '2026-11-25'; validUntil = '2026-12-25'
    subject = 'Quotation for customer portal development'; projectName = 'Self-service portal'
    referenceNumber = 'BTW-RFP-2026-07'; overallDiscountType = 'AMOUNT'; overallDiscountValue = 15000
    template = 'minimal'; pdfLanguage = 'EN'; paymentTerms = 'Milestone based - 30/40/30'
    deliveryTimeline = '10 weeks'; warranty = '90 days post go-live support'
    notes = 'Includes staging environment and two rounds of UAT.'; terms = 'Change requests billed separately.'
    items = @(
      @{ name = 'UI/UX design sprint'; description = 'Discovery, wireframes and clickable prototype'; hsnSac = '998314'; unit = 'LOT'; quantity = 1; rate = 85000; gstRate = 18 },
      @{ name = 'Frontend development'; description = 'React + TypeScript portal'; hsnSac = '998314'; unit = 'HRS'; quantity = 320; rate = 1200; gstRate = 18 },
      @{ name = 'Backend APIs'; description = 'Node.js APIs and PostgreSQL schema'; hsnSac = '998314'; unit = 'HRS'; quantity = 260; rate = 1350; gstRate = 18 }
    )
    charges = @(
      @{ name = 'Cloud setup & CI pipeline'; amount = 18000; isTaxable = $true; gstRate = 18 }
    )
  },
  @{
    customer = 'Chennai Fabrics & Co'; status = 'ACCEPTED'; date = '2026-10-30'; validUntil = '2026-11-30'
    subject = 'Annual uniform supply quotation'; projectName = '2026 uniform refresh'
    referenceNumber = 'CF/PO/2026/441'; overallDiscountType = 'NONE'; overallDiscountValue = 0
    template = 'classic'; pdfLanguage = 'EN'; paymentTerms = '30 days from delivery'
    deliveryTimeline = '3 weeks'; warranty = 'Replacement for manufacturing defects'
    notes = 'Sizes to be confirmed before dispatch.'; terms = 'Freight included within Tamil Nadu.'
    items = @(
      @{ name = 'Cotton formal shirts'; description = 'Light blue, embroidered logo'; hsnSac = '620520'; unit = 'NOS'; quantity = 180; rate = 850; discountPct = 8; gstRate = 12 },
      @{ name = 'Cotton trousers'; description = 'Navy blue, regular fit'; hsnSac = '620342'; unit = 'NOS'; quantity = 180; rate = 1150; discountPct = 8; gstRate = 12 }
    )
    charges = @(
      @{ name = 'Logo embroidery'; amount = 12000; isTaxable = $true; gstRate = 12 }
    )
  },
  @{
    customer = 'Ahmedabad Polymers Pvt Ltd'; status = 'DRAFT'; date = '2026-12-02'; validUntil = '2027-01-02'
    subject = 'Injection moulding machine spares'; projectName = 'Line 3 maintenance'
    referenceNumber = 'APL/IND/7781'; overallDiscountType = 'PERCENT'; overallDiscountValue = 3
    template = 'modern'; pdfLanguage = 'EN'; paymentTerms = '50% advance'
    deliveryTimeline = '2 weeks'; warranty = '6 months'
    notes = 'Draft - awaiting final part list from plant team.'; terms = 'Prices ex-works Ahmedabad.'
    items = @(
      @{ name = 'Screw barrel assembly'; description = 'Bimetallic, 45mm'; hsnSac = '847790'; unit = 'NOS'; quantity = 2; rate = 68000; gstRate = 18 },
      @{ name = 'Heater bands'; description = 'Ceramic heater bands, 220V'; hsnSac = '851680'; unit = 'NOS'; quantity = 12; rate = 2200; gstRate = 18 }
    )
    charges = @(
      @{ name = 'Packaging & forwarding'; amount = 4500; isTaxable = $true; gstRate = 18 }
    )
  },
  @{
    customer = 'Pune Design Studio'; status = 'REJECTED'; date = '2026-10-12'; validUntil = '2026-11-12'
    subject = 'Brand identity and collateral package'; projectName = 'Rebrand 2026'
    referenceNumber = 'PDS/BR/26'; overallDiscountType = 'PERCENT'; overallDiscountValue = 10
    template = 'classic'; pdfLanguage = 'HI'; paymentTerms = '50% advance, 50% on delivery'
    deliveryTimeline = '4 weeks'; warranty = 'Two revision rounds included'
    notes = 'Client chose an in-house route.'; terms = 'Source files handed over on full payment.'
    items = @(
      @{ name = 'Logo and identity system'; description = 'Primary logo, lockups, colour palette'; hsnSac = '998391'; unit = 'LOT'; quantity = 1; rate = 65000; gstRate = 18 },
      @{ name = 'Stationery design'; description = 'Business cards, letterhead, envelope'; hsnSac = '998391'; unit = 'LOT'; quantity = 1; rate = 18000; gstRate = 18 },
      @{ name = 'Social media templates'; description = '12 editable post templates'; hsnSac = '998391'; unit = 'LOT'; quantity = 1; rate = 22000; gstRate = 18 }
    )
    charges = @()
  },
  @{
    customer = 'Sunrise Interiors Pvt Ltd'; status = 'EXPIRED'; date = '2026-08-05'; validUntil = '2026-09-05'
    subject = 'Reception area refurbishment'; projectName = 'Reception refresh'
    referenceNumber = 'SI/Q/2026/88'; overallDiscountType = 'NONE'; overallDiscountValue = 0
    template = 'minimal'; pdfLanguage = 'EN'; paymentTerms = '100% on completion'
    deliveryTimeline = '3 weeks'; warranty = '6 months'
    notes = 'Validity lapsed; client deferred to next quarter.'; terms = 'Site access 9am to 6pm.'
    items = @(
      @{ name = 'Reception desk'; description = 'Custom veneer finish'; hsnSac = '940360'; unit = 'NOS'; quantity = 1; rate = 95000; gstRate = 18 },
      @{ name = 'Accent lighting'; description = 'Profile lights and pendant fixtures'; hsnSac = '940510'; unit = 'LOT'; quantity = 1; rate = 42000; gstRate = 18 }
    )
    charges = @(
      @{ name = 'Installation'; amount = 6500; isTaxable = $true; gstRate = 18 }
    )
  }
)

Write-Host 'Creating quotations...'
$existingQuotations = (Invoke-Api -Method GET -Path '/quotations?limit=100').items
$createdQuotations = @()
foreach ($q in $quotations) {
  $payload = $q.Clone()
  $payload.customerId = $customerIds[$q.customer]
  $payload.status = if ($q.status -eq 'DRAFT') { 'DRAFT' } else { 'SENT' }
  $payload.Remove('customer')
  $match = $existingQuotations | Where-Object {
    $_.customerId -eq $payload.customerId -and $_.referenceNumber -eq $payload.referenceNumber
  } | Select-Object -First 1
  if ($match) {
    $created = $match
    Write-Host "  = $($created.number)  $($q.customer)  (already exists)"
  } else {
    $created = Invoke-Api -Method POST -Path '/quotations' -Body $payload
    if ($q.status -ne 'DRAFT' -and $q.status -ne 'SENT') {
      $created = Invoke-Api -Method PATCH -Path "/quotations/$($created.id)/status" -Body @{ status = $q.status }
    }
    Write-Host "  + $($created.number)  $($q.customer)  $($q.status)"
  }
  $createdQuotations += $created
}

$invoices = @(
  @{
    customer = 'Bengaluru Techworks LLP'; status = 'UNPAID'; date = '2026-11-28'; dueDate = '2026-12-28'
    paymentTerms = 'Net 30'; notes = 'Milestone 1 - discovery and design.'; terms = 'Pay by NEFT/UPI.'
    items = @(
      @{ name = 'UI/UX design sprint'; description = 'Discovery, wireframes and prototype'; hsnSac = '998314'; unit = 'LOT'; quantity = 1; rate = 85000; gstRate = 18 },
      @{ name = 'Project management'; description = 'Sprint planning and coordination'; hsnSac = '998314'; unit = 'HRS'; quantity = 40; rate = 900; gstRate = 18 }
    )
  },
  @{
    customer = 'Chennai Fabrics & Co'; status = 'UNPAID'; date = '2026-11-20'; dueDate = '2026-12-20'
    paymentTerms = '30 days from delivery'; notes = 'Uniform supply - batch 1 of 2.'; terms = 'Freight included.'
    items = @(
      @{ name = 'Cotton formal shirts'; description = 'Light blue, embroidered logo'; hsnSac = '620520'; unit = 'NOS'; quantity = 90; rate = 850; discountPct = 8; gstRate = 12 },
      @{ name = 'Cotton trousers'; description = 'Navy blue, regular fit'; hsnSac = '620342'; unit = 'NOS'; quantity = 90; rate = 1150; discountPct = 8; gstRate = 12 }
    )
  },
  @{
    customer = 'Sunrise Interiors Pvt Ltd'; status = 'DRAFT'; date = '2026-12-03'; dueDate = '2027-01-03'
    paymentTerms = '40% advance'; notes = 'Draft invoice for advance milestone.'; terms = 'Work starts after advance.'
    items = @(
      @{ name = 'Modular workstations'; description = '1200mm workstations with cable management'; hsnSac = '940310'; unit = 'NOS'; quantity = 10; rate = 12500; gstRate = 18 },
      @{ name = 'Installation & site supervision'; description = 'Advance milestone'; hsnSac = '995411'; unit = 'LOT'; quantity = 1; rate = 25000; gstRate = 18 }
    )
  },
  @{
    # Deliberately past its due date so the dashboard "Payment reminders"
    # automation has an overdue invoice to draft follow-ups for.
    customer = 'Chennai Fabrics & Co'; status = 'UNPAID'
    date = (Get-Date).AddDays(-45).ToString('yyyy-MM-dd'); dueDate = (Get-Date).AddDays(-15).ToString('yyyy-MM-dd')
    paymentTerms = 'Net 20'; notes = 'Overdue balance - reminder automation demo.'; terms = 'Pay by NEFT/UPI.'
    items = @(
      @{ name = 'Cotton formal shirts'; description = 'Light blue, embroidered logo'; hsnSac = '620520'; unit = 'NOS'; quantity = 60; rate = 850; discountPct = 5; gstRate = 12 },
      @{ name = 'Cotton trousers'; description = 'Navy blue, regular fit'; hsnSac = '620342'; unit = 'NOS'; quantity = 60; rate = 1150; discountPct = 5; gstRate = 12 }
    )
  }
)

Write-Host 'Creating invoices...'
$existingInvoices = (Invoke-Api -Method GET -Path '/invoices?limit=100').items
$createdInvoices = @()
foreach ($inv in $invoices) {
  $payload = $inv.Clone()
  $payload.customerId = $customerIds[$inv.customer]
  $payload.Remove('customer')
  $match = $existingInvoices | Where-Object {
    $_.customerId -eq $payload.customerId -and $_.notes -eq $payload.notes
  } | Select-Object -First 1
  if ($match) {
    $created = $match
    Write-Host "  = $($created.number)  $($inv.customer)  (already exists)"
  } else {
    $created = Invoke-Api -Method POST -Path '/invoices' -Body $payload
    Write-Host "  + $($created.number)  $($inv.customer)  $($inv.status)"
  }
  $createdInvoices += $created
}

Write-Host ''
Write-Host "Done: $($customers.Count) client companies, $($createdQuotations.Count) quotations, $($createdInvoices.Count) invoices."
