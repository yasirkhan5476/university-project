const express = require('express');
const pg=require('pg');
const Pool = pg.Pool;
const cors = require("cors");
const multer = require('multer');

require('dotenv').config();
const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: {
        rejectUnauthorized: false   
    }    
});
const app = express();
app.use(cors());
app.use(express.json());

app.get("/roomtype", async (req, res) => {
    try{
        const result = await pool.query("select *from roomtype;");
        res.json(result.rows);
    }catch(err){
        res.status(500).json({error: err.message});
    }
});
app.get("/roomstatus", async (req, res) => {
    try{
        const result = await pool.query("select *from roomstatus;");
        res.json(result.rows);
    }catch(err){
        res.status(500).json({error: err.message});
    }
});

// Configure Multer to save files directly into your React public folder
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    // Keeps your exact path strategy pointing to the frontend public images folder
    cb(null, "../frontend/public/Images"); 
  },
  filename: function (req, file, cb) {
    const uniqueSuffix = Date.now() + "-" + Math.round(Math.random() * 1e9);
    cb(null, uniqueSuffix + "-" + file.originalname);
  }
});

const upload = multer({ storage: storage });

// ✅ PostgreSQL Conversion matching your exact table schema
app.post("/addroom", upload.single("image"), async (req, res) => {
    try {
        const { roomNumber, floor, roomTypeID, roomStatusID, description } = req.body;
        
        // 1. Validate that all required fields and the file exist
        if (!roomNumber || !floor || !roomTypeID || !roomStatusID || !req.file) {
            return res.status(400).json({ 
                success: false, 
                error: "All fields are required, including the room image." 
            });
        }

        // Extract the filename saved inside '../frontend/public/Images'
        const imagePath = req.file.filename; 

        // 2. SQL Insert query matching your PostgreSQL table casing exactly
        const queryText = `
            INSERT INTO Room (RoomNumber, Floor, RoomTypeID, image, RoomStatusID, Description)
            VALUES ($1, $2, $3, $4, $5, $6)
            RETURNING *;
        `;
        
        // 3. Explicitly parse fields into Integers so PostgreSQL doesn't throw a type error
        const values = [
            roomNumber, 
            parseInt(floor, 10), 
            parseInt(roomTypeID, 10), 
            imagePath, 
            parseInt(roomStatusID, 10), 
            description ? description.trim() : null
        ];

        const result = await pool.query(queryText, values);
        
        res.status(201).json({
            success: true,
            message: "Room created successfully!",
            room: result.rows[0]
        });

    } catch (err) {
        console.error("Database Insert Error:", err);
        if (err.code === '23505') {
            return res.status(400).json({ error: "This room number already exists." });
        }
        res.status(500).json({ error: err.message });
    }
});
app.get("/viewrooms", async (req, res) => {
    try {
        const queryText = `
            SELECT 
                r.RoomID,
                r.RoomNumber,
                r.Floor,
                r.image,
                r.Description,
                t.typename AS RoomType,
                t.baseprice AS Price,
                t.capacity ,
                s.statusname AS Status
            FROM room r
            JOIN roomtype t ON r.roomtypeID = t.roomtypeID
            JOIN roomstatus s ON r.roomstatusID = s.roomstatusID
            ORDER BY r.roomid DESC;
        `;
        
        const result = await pool.query(queryText);
        res.json(result.rows);
    } catch (err) {
        console.error("❌ Database Fetch Error:", err);
        res.status(500).json({ error: err.message });
    }
});
app.delete("/deleteroom/:id", async (req, res) => {
    try {
        const { id } = req.params;
        const result = await pool.query("DELETE FROM Room WHERE RoomID = $1 RETURNING *;", [parseInt(id, 10)]);

        if (result.rowCount === 0) {
            return res.status(404).json({ success: false, error: "Room index not located." });
        }
        res.status(200).json({ success: true, message: "Deleted successfully." });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// 2. ✅ SINGLE ROOM FETCH API: Used to pre-populate the separate update page inputs
app.get("/getroom/:id", async (req, res) => {
    try {
        const { id } = req.params;
        const result = await pool.query("SELECT * FROM Room WHERE RoomID = $1", [parseInt(id, 10)]);
        
        if (result.rowCount === 0) {
            return res.status(404).json({ error: "Room record not found." });
        }
        res.status(200).json(result.rows[0]);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// 3. ✅ PUT UPDATE API: Updates database rows (Retains existing picture if a new file isn't uploaded)
app.put("/updateroom/:id", upload.single("image"), async (req, res) => {
    try {
        const { id } = req.params;
        const { roomNumber, floor, roomTypeID, roomStatusID, description } = req.body;

        const existing = await pool.query("SELECT image FROM Room WHERE RoomID = $1", [parseInt(id, 10)]);
        if (existing.rowCount === 0) {
            return res.status(404).json({ success: false, error: "Room index profile missing." });
        }

        // Use new file name string if present, otherwise default to existing entry path string
        const finalImage = req.file ? req.file.filename : existing.rows[0].image;

        const updateQuery = `
            UPDATE room 
            SET roomnumber = $1, floor = $2, roomtypeID = $3, roomstatusID = $4, image = $5, description = $6
            WHERE roomid = $7 RETURNING *;
        `;

        const values = [
            roomNumber,
            parseInt(floor, 10),
            parseInt(roomTypeID, 10),
            parseInt(roomStatusID, 10),
            finalImage,
            description ? description.trim() : null,
            parseInt(id, 10)
        ];

        await pool.query(updateQuery, values);
        res.status(200).json({ success: true, message: "Room state updated perfectly." });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});
app.listen(4000, () => {
    console.log('Server is running on port 4000');
});
