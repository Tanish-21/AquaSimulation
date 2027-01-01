AquaSimulation 🌊

AquaSimulation is an ESP32-based virtual water quality monitoring system. It uses Wokwi for hardware simulation and a React dashboard to display live sensor readings, alerts, and safety LED responses.

🚀 How to Run the Virtual Simulation

Step 1: Set Up Wokwi

Open Wokwi.

Create a new ESP32 project.

Copy and paste the following project files:

wokwi/sketch.ino

wokwi/diagram.json

wokwi/libraries.txt

Step 2: Start the Simulation

Click Start Simulation in Wokwi.

Wait for the ESP32 simulation to start.

Check that all virtual components are working.

Step 3: Start the React Dashboard

Open your project in a terminal.

Navigate to the frontend directory.

Install the required dependencies.

Start the development server.

cd frontend
npm install
npm run dev

Open the dashboard at the local URL displayed in your terminal (usually http://localhost:5173/dashboard).

Navigate to the Virtual Simulation card.
