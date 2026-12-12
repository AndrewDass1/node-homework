const { userSchema } = require("../validation/userSchema");
const crypto = require("crypto");
const util = require("util");
const scrypt = util.promisify(crypto.scrypt);
const Joi = require("joi");
const { StatusCodes } = require("http-status-codes");

const prisma = require("../db/prisma.js");

const { randomUUID } = require("crypto");
const jwt = require("jsonwebtoken");

const cookieFlags = (req) => {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production", // only when HTTPS is available
    sameSite: "Strict",
  };
};

const setJwtCookie = (req, res, user) => {
  // Sign JWT
  const payload = { id: user.id, csrfToken: randomUUID() };
  const token = jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: "1h" }); // 1 hour expiration
  // Set cookie.  Note that the cookie flags have to be different in production and in test.
  res.cookie("jwt", token, { ...cookieFlags(req), maxAge: 3600000 }); // 1 hour expiration
  return payload.csrfToken; // this is needed in the body returned by logon() or register()
};

async function hashPassword(password){
  const salt = crypto.randomBytes(16).toString("hex");
  const derivedKey = await scrypt(password, salt, 64);
  return `${salt}:${derivedKey.toString("hex")}`;
}

async function comparePassword(inputPassword, storedHash) {
  const [salt, key] = storedHash.split(":");
  const keyBuffer = Buffer.from(key, "hex");
  const derivedKey = await scrypt(inputPassword, salt, 64);
  return crypto.timingSafeEqual(keyBuffer, derivedKey);
}

async function register(req, res, next){
    let isPerson = false;
    if (req.body.recaptchaToken) {
        const token = req.body.recaptchaToken;
        const params = new URLSearchParams();
        params.append("secret", process.env.RECAPTCHA_SECRET);
        params.append("response", token);
        params.append("remoteip", req.ip);
        const response = await fetch(
        // might throw an error that would cause a 500 from the error handler
        "https://www.google.com/recaptcha/api/siteverify",
        {
            method: "POST",
            body: params.toString(),
            headers: {
            "Content-Type": "application/x-www-form-urlencoded",
            },
        },
        );
        const data = await response.json();
        if (data.success) isPerson = true;
        delete req.body.recaptchaToken;
    } else if (
        process.env.RECAPTCHA_BYPASS &&
        req.get("X-Recaptcha-Test") === process.env.RECAPTCHA_BYPASS
    ) {
        // might be a test environment
        isPerson = true;
    }
    if (!isPerson) {
        return res
        .status(StatusCodes.BAD_REQUEST)
        .json({ message: "Bot verification failed. Please complete the reCAPTCHA." });
    }

    const { error, value } = userSchema.validate(req.body, {
        abortEarly: false,
    });
    
    if (error) {
    return res.status(400).json({
      message: "Validation failed",
      details: error.details,
    });
  }
    let user = null;
    const name = value.name;
    const email = value.email;
    const hashedPassword = await hashPassword(value.password);

    try {
        const result = await prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
                data: {name, email, hashedPassword},
                select: {name: true, email: true, id: true}
            })

        const newUser = user;
        req.user_id = newUser.id;

        const welcomeTaskData = [
            {title: "Complete your profile", userId: newUser.id, priority: "medium"},
            {title: "Add your first task", userId: newUser.id, priority: "high"},
            {title: "Explore the app", userId: newUser.id, priority: "low"}
        ];

        await tx.task.createMany({data: welcomeTaskData});

        const welcomeTasks = await tx.task.findMany({
            where: {
                userId: newUser.id,
                title: { in: welcomeTaskData.map(t => t.title) }
            },
            select: {
                id: true,
                title: true,
                isCompleted: true,
                userId: true,
                priority: true
            }
        });


        return {
            user: newUser,
            welcomeTasks,
            transactionStatus: "success",
            csrfToken: setJwtCookie(req, res, user),
        };

        }
    )
    return res.status(201).json(result);
    } catch (e) {
        if (e.code === "P2002") {
            return res.status(400).json({ error: "Email already registered" });
        } else {
            return next(e);
        }
    }
}

async function logon(req, res){
    const userSchema = Joi.object({
        email: Joi.string().trim().lowercase().required().email(),
        password: Joi.string()
        .trim()
        .min(8)
        .pattern(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^a-zA-Z0-9]).+$/)
        .required()
        .messages({
          "string.pattern.base":
            "Password must be at least 8 characters long and include upper and lower case letters, a number, and a special character.",
        }),
    });

    const { error, value } = userSchema.validate(req.body, {
        abortEarly: false,
    });

    if (error) {
        return res.status(400).json({
            message: error.message,
        });
    } 

    let email = value.email;
    const password = value.password;

    const user = await prisma.user.findUnique({ where: { email }});

    if (user === null) {
        return res.status(401).json({message: "No data found."})
    }

    const goodCredentials = user && await comparePassword(password, user.hashedPassword);

    if(goodCredentials) {
        req.user_id = user.id;

        res.status(200).json({
            name: user.name,
            email: user.email,
            csrfToken: setJwtCookie(req, res, user),
        })
    }
    else {
        res.status(401).json({
            message: "Authentication required."
        });
    }
}

async function logoff(req, res){
    req.user_id = null
    res.clearCookie("jwt", cookieFlags(req))
    res.status(200).send()
}

module.exports = {register, logon, logoff};

// so, global makes the data appear everywhere, that means all the previous names, emails and passwords can be found in the logon function