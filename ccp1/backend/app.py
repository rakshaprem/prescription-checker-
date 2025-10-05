from flask import Flask, request, jsonify
from logic.checker import check_interactions

app = Flask(__name__)

@app.route('/check', methods=['POST'])
def check_medicines():
    data = request.json
    medicines = data.get('medicines', [])
    results = check_interactions(medicines)
    return jsonify(results)

if __name__ == '__main__':
    app.run(debug=True)
