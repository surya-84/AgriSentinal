
const mongoose = require("mongoose");
const User = require("./User.js");

async function main() {
    try {
        // 1. CONNECT TO MONGODB
        await mongoose.connect(
            "mongodb://127.0.0.1:27017/agrisentinel"
        );

        console.log("MongoDB Connected Successfully!");

        // =====================================
        // CREATE - Insert a new farmer
        // =====================================

        const newFarmer = await User.create({
            name: "Surya",
            email: "surya@example.com",
            password: "password123",
            phone: "9876543210",
            role: "farmer",
            language: "en"
        });

        console.log("\n1. CREATE - Farmer Created:");
        console.log(newFarmer);

        // =====================================
        // READ - Find the farmer
        // =====================================

        const farmer = await User.findById(newFarmer._id);

        console.log("\n2. READ - Farmer Details:");
        console.log(farmer);

        // =====================================
        // UPDATE - Modify farmer details
        // =====================================

        const updatedFarmer = await User.findByIdAndUpdate(
            newFarmer._id,
            {
                name: "Surya Kumar",
                language: "te"
            },
            {
                new: true,
                runValidators: true
            }
        );

        console.log("\n3. UPDATE - Updated Farmer:");
        console.log(updatedFarmer);

        // =====================================
        // DELETE - Remove the farmer
        // =====================================

        // Uncomment this section when you want
        // to permanently delete the test record.

        /*
        const deletedFarmer = await User.findByIdAndDelete(
            newFarmer._id
        );

        console.log("\n4. DELETE - Deleted Farmer:");
        console.log(deletedFarmer);
        */

    } catch (error) {
        console.error("Error:", error);
    } finally {
        // CLOSE DATABASE CONNECTION
        await mongoose.connection.close();
        console.log("\nMongoDB Connection Closed.");
    }
}

main();
