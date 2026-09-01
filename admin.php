<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <title>Tastea SnackPass - Admin Dashboard</title>
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <script src="https://cdn.tailwindcss.com"></script>
    <script src="https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js"></script>
    <script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2"></script>
</head>
<body class="bg-gray-50 p-6">
    <div class="max-w-4xl mx-auto space-y-8">
        <h1 class="text-2xl font-bold text-gray-800">Tastea Admin Dashboard (Vercel Ready)</h1>

        <!-- Add Location & Generate QR -->
        <div class="bg-white p-6 rounded-lg shadow">
            <h2 class="text-lg font-semibold mb-4">Add Building / Location & Generate QR</h2>
            <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
                <input type="text" id="b-name" placeholder="Building Name" class="border p-2 rounded">
                <input type="text" id="f-no" placeholder="Floor Number" class="border p-2 rounded">
                <input type="text" id="blk-no" placeholder="Block Number" class="border p-2 rounded">
                <button onclick="createLocation()" class="md:col-span-3 bg-blue-600 text-white p-2 rounded font-medium">Create Location & QR</button>
            </div>
        </div>

        <!-- Locations & QR Display -->
        <div class="bg-white p-6 rounded-lg shadow">
            <h2 class="text-lg font-semibold mb-4">Active QR Codes</h2>
            <div id="locations-list" class="grid grid-cols-1 md:grid-cols-2 gap-4"></div>
        </div>

        <!-- Add Menu Item -->
        <div class="bg-white p-6 rounded-lg shadow">
            <h2 class="text-lg font-semibold mb-4">Add Menu Item</h2>
            <div class="grid grid-cols-1 md:grid-cols-4 gap-4">
                <input type="text" id="m-name" placeholder="Item Name" class="border p-2 rounded">
                <select id="m-type" class="border p-2 rounded">
                    <option value="veg">Veg Special</option>
                    <option value="non_veg">Non-Veg Special</option>
                    <option value="other">Scrolling Item</option>
                </select>
                <input type="number" id="m-price" placeholder="Price" class="border p-2 rounded">
                <input type="number" id="m-stock" placeholder="Stock Qty" value="100" class="border p-2 rounded">
                <button onclick="addMenu()" class="md:col-span-4 bg-green-600 text-white p-2 rounded font-medium">Save Menu Item</button>
            </div>
        </div>
    </div>

    <script>
        const SUPABASE_URL = "http://nqracjckmojkttgoemsl.supabase.co";
        const SUPABASE_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5xcmFjamNrbW9qa3R0Z29lbXNsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODgyNTgxODEsImV4cCI6MjEwMzgzNDE4MX0.DHxSkoTrHflsEP18J4i3j84uvNnmKWxjAeglopK3U10";
        const supabaseClient = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

        async function createLocation() {
            const building_name = document.getElementById('b-name').value;
            const floor_no = document.getElementById('f-no').value;
            const block_no = document.getElementById('blk-no').value;
            if(!building_name) { alert('Enter building name'); return; }

            const qr_code_hash = 'qr_' + Math.random().toString(36.substring(2, 9)) + Date.now();
            const { error } = await supabaseClient.from('locations').insert([{ building_name, floor_no, block_no, qr_code_hash }]);
            if(error) alert('Error: ' + error.message);
            else { alert('Location Created!'); loadLocations(); }
        }

        async function loadLocations() {
            const { data } = await supabaseClient.from('locations').select('*');
            let html = '';
            if(data) {
                data.forEach(loc => {
                    html += `<div class="border p-4 rounded flex items-center justify-between">
                        <div>
                            <p class="font-bold">${loc.building_name}</p>
                            <p class="text-sm text-gray-600">Floor: ${loc.floor_no} | Block: ${loc.block_no}</p>
                        </div>
                        <div id="qr-${loc.qr_code_hash}"></div>
                    </div>`;
                });
                document.getElementById('locations-list').innerHTML = html;
                data.forEach(loc => {
                    document.getElementById(`qr-${loc.qr_code_hash}`).innerHTML = "";
                    new QRCode(document.getElementById(`qr-${loc.qr_code_hash}`), {
                        text: window.location.origin + `/index.html?qr=${loc.qr_code_hash}`,
                        width: 70, height: 70
                    });
                });
            }
        }
        loadLocations();

        async function addMenu() {
            const name = document.getElementById('m-name').value;
            const type = document.getElementById('m-type').value;
            const price = parseFloat(document.getElementById('m-price').value);
            const available_stock = parseInt(document.getElementById('m-stock').value);
            if(!name || !price) { alert('Fill fields'); return; }

            const { error } = await supabaseClient.from('menu_items').insert([{ name, type, price, available_stock }]);
            if(error) alert('Error: ' + error.message);
            else alert('Menu Saved!');
        }
    </script>
</body>
</html>