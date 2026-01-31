import json
import random
import os

input_path = r'c:\Github\group-2\frontend\app\static\data\songs.json'
output_path = r'c:\Github\group-2\frontend\app\static\data\songs50k.json'

print(f"Reading {input_path}...")

try:
    with open(input_path, 'r', encoding='utf-8') as f:
        data = json.load(f)
    
    # Check if data is a list
    if isinstance(data, list):
        total_songs = len(data)
        print(f"Total songs found: {total_songs}")
        
        if total_songs > 50000:
            sample = random.sample(data, 50000)
            print(f"Sampled 50,000 songs.")
        else:
            sample = data
            print(f"Total songs less than 50,000, using all {total_songs} songs.")
            
        with open(output_path, 'w', encoding='utf-8') as f:
            json.dump(sample, f)
        print(f"Successfully wrote to {output_path}")
        
    else:
        print("Error: JSON root is not a list.")

except FileNotFoundError:
    print(f"Error: File not found at {input_path}")
except Exception as e:
    print(f"An error occurred: {e}")
